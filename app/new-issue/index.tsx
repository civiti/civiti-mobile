import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CameraControls } from '@/components/new-issue/camera-controls';
import { CameraIconButton } from '@/components/new-issue/camera-icon-button';
import { CameraMessage } from '@/components/new-issue/camera-message';
import { CameraNotice } from '@/components/new-issue/camera-notice';
import { useShotPosition } from '@/components/new-issue/camera-position';
import { usePhotoQueue } from '@/components/new-issue/photo-queue';
import { PhotoStrip, STRIP_HEIGHT } from '@/components/new-issue/photo-strip';
import { ThemedText } from '@/components/themed-text';
import { Localization } from '@/constants/localization';
import { Spacing } from '@/constants/spacing';
import { BrandColors } from '@/constants/theme';
import { MAX_ISSUE_PHOTOS } from '@/constants/validation';
import { isIpad, useIsWindowedIpad } from '@/hooks/use-is-windowed-ipad';
import { useIssueDraft } from '@/store/issue-draft-context';
import { getExifPosition } from '@/utils/device-position';
import { withTimeout } from '@/utils/with-timeout';

const text = Localization.newIssue;

/** Android never answers when the camera closes during a shot. */
const MAX_CAPTURE_MS = 10_000;
/** Saving compresses the photo again, so a little less here only makes it faster. */
const CAPTURE_QUALITY = 0.9;

export default function CameraScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { draft, getDraft, isLoading, removePhoto, discard, autofill } = useIssueDraft();
  const { pending, add, waitUntilSaved, waitUntilLocated } = usePhotoQueue();
  const photoCount = draft.photos.length + pending.length;
  const freePlaces = MAX_ISSUE_PHOTOS - photoCount;

  // Until something happens here, the photos are from an earlier visit.
  const [isResuming, setIsResuming] = useState(true);
  const [isPicking, setIsPicking] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  // ─── Camera ───────────────────────────────────────────────────

  const [permission, , refreshPermission] = useCameraPermissions({ request: true });
  const [isReady, setIsReady] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isTorchOn, setIsTorchOn] = useState(false);
  const isFocused = useIsFocused();
  const isWindowed = useIsWindowedIpad();
  const cameraRef = useRef<CameraView>(null);

  // Two previews can't run at once. In the background expo-camera stops by itself.
  const isCameraOn = isFocused && permission?.granted === true && !hasFailed;
  const getShotPosition = useShotPosition(isCameraOn);

  // The camera starts anew each time this screen comes back.
  useFocusEffect(
    useCallback(
      () => () => {
        setIsReady(false);
        setIsTorchOn(false);
        setHasFailed(false);
      },
      [],
    ),
  );

  // Back from Settings, or from the app that was using the camera.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setHasFailed(false);
      void refreshPermission();
    });
    return () => subscription.remove();
  }, [refreshPermission]);

  const handleCameraFailure = ({ message }: { message: string }) => {
    console.warn('[new-issue] The camera did not start:', message);
    setIsReady(false);
    setHasFailed(true);
  };

  // ─── Photos ───────────────────────────────────────────────────

  const shoot = async () => {
    const camera = cameraRef.current;
    if (!camera) return;
    setIsResuming(false);
    setIsCapturing(true);
    const photo = withTimeout(camera.takePictureAsync({ quality: CAPTURE_QUALITY }), MAX_CAPTURE_MS);
    add(photo, getShotPosition());
    // Only the camera has to be free again. Saving goes on during the next photos.
    await photo.catch(() => undefined);
    setIsCapturing(false);
  };

  const pick = async () => {
    setIsPicking(true);
    try {
      const { assets } = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        allowsMultipleSelection: true,
        orderedSelection: true,
        selectionLimit: freePlaces,
        exif: true,
      });
      if (assets) setIsResuming(false);
      assets?.forEach((asset) =>
        add(Promise.resolve(asset), Promise.resolve(getExifPosition(asset.exif))),
      );
    } catch (err) {
      console.warn('[new-issue] The gallery failed:', err);
      Alert.alert(text.photoFailed);
    }
    setIsPicking(false);
  };

  const startOver = () =>
    Alert.alert(text.startOverTitle, text.startOverMessage, [
      { text: Localization.actions.cancel, style: 'cancel' },
      { text: text.startOver, style: 'destructive', onPress: discard },
    ]);

  // ─── Leaving ──────────────────────────────────────────────────

  const finish = async () => {
    setIsLeaving(true);
    setIsResuming(false);
    await waitUntilSaved();
    const hasPhotos = () => getDraft().photos.length > 0;
    // The only photo may have failed, or be deleted while its place is awaited.
    if (hasPhotos()) await Promise.all([autofill(), waitUntilLocated()]);
    if (hasPhotos()) router.navigate('/new-issue/place');
    setIsLeaving(false);
  };

  const close = async (shouldDiscard: boolean) => {
    setIsLeaving(true);
    await waitUntilSaved();
    if (shouldDiscard) discard();
    router.back();
  };

  const askToClose = () => {
    if (isLeaving) return;
    if (photoCount === 0) {
      router.back();
      return;
    }
    Alert.alert(
      text.closeTitle,
      text.closeMessage,
      [
        { text: Localization.actions.cancel, style: 'cancel' },
        { text: text.deleteDraft, style: 'destructive', onPress: () => void close(true) },
        { text: text.keepDraft, onPress: () => void close(false) },
      ],
      { cancelable: true },
    );
  };

  const onHardwareBack = useEffectEvent(() => {
    askToClose();
    return true;
  });
  useEffect(() => {
    if (!isFocused) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', onHardwareBack);
    return () => subscription.remove();
  }, [isFocused]);

  // ─── View ─────────────────────────────────────────────────────

  const canAdd = freePlaces > 0 && !isLoading && !isLeaving;

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, Spacing.lg),
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {isFocused && <StatusBar style="light" />}

      <View style={styles.topBar}>
        <CameraIconButton icon="xmark" label={Localization.actions.close} onPress={askToClose} />
        <ThemedText
          type="h3"
          style={styles.title}
          accessibilityRole="header"
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {text.cameraTitle}
        </ThemedText>
        {/* Many iPads have no light, and nothing tells the app which ones do. */}
        {isCameraOn && !isIpad() ? (
          <CameraIconButton
            icon={isTorchOn ? 'flashlight.on.fill' : 'flashlight.off.fill'}
            label={isTorchOn ? text.torchOff : text.torchOn}
            onPress={() => setIsTorchOn(!isTorchOn)}
          />
        ) : (
          <View style={styles.noTorch} />
        )}
      </View>

      <View style={styles.preview}>
        {isCameraOn && (
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            enableTorch={isTorchOn}
            responsiveOrientationWhenOrientationLocked
            onCameraReady={() => setIsReady(true)}
            onMountError={handleCameraFailure}
          />
        )}
        {isResuming && !isLoading && photoCount > 0 && (
          <CameraNotice message={text.draftFound} actionLabel={text.startOver} onAction={startOver} />
        )}
        {isCameraOn && isWindowed && <CameraNotice message={text.cameraWindowed} />}
        {freePlaces <= 0 && <CameraNotice message={text.photoLimit(MAX_ISSUE_PHOTOS)} />}
        {permission?.granted === false && (
          <CameraMessage
            message={text.cameraDenied}
            actionLabel={text.openSettings}
            onAction={() => void Linking.openSettings()}
          />
        )}
        {permission?.granted && hasFailed && (
          <CameraMessage
            message={text.cameraFailed}
            actionLabel={Localization.actions.retry}
            onAction={() => setHasFailed(false)}
          />
        )}
      </View>

      <View style={styles.strip}>
        {photoCount > 0 ? (
          <PhotoStrip photos={draft.photos} pending={pending} onRemove={removePhoto} />
        ) : (
          <ThemedText type="caption" style={styles.hint} maxFontSizeMultiplier={2}>
            {text.cameraHint}
          </ThemedText>
        )}
      </View>

      <CameraControls
        photoCount={photoCount}
        canShoot={canAdd && isCameraOn && isReady && !isCapturing}
        canPick={canAdd && !isPicking}
        isLeaving={isLeaving}
        onShoot={() => void shoot()}
        onPick={() => void pick()}
        onDone={() => void finish()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: BrandColors.black,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
  },
  title: {
    flex: 1,
    color: BrandColors.white,
    textAlign: 'center',
  },
  noTorch: {
    width: 48,
  },
  preview: {
    flex: 1,
    overflow: 'hidden',
  },
  strip: {
    minHeight: STRIP_HEIGHT,
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  hint: {
    paddingTop: Spacing.md,
    paddingHorizontal: Spacing['2xl'],
    color: BrandColors.white,
    textAlign: 'center',
  },
});
