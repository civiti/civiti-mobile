import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Localization } from '@/constants/localization';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { BrandColors } from '@/constants/theme';
import { MAX_ISSUE_PHOTOS } from '@/constants/validation';

const SHUTTER_SIZE = 72;
/** Keeps the buttons within reach of each other on a tablet. */
const MAX_WIDTH = 480;
/** The buttons share one row of a narrow phone, so their text can't grow without end. */
const MAX_FONT_SCALE = 1.4;

type CameraControlsProps = {
  photoCount: number;
  canShoot: boolean;
  canPick: boolean;
  /** "Gata" was pressed and the photos are still being saved. */
  isLeaving: boolean;
  onShoot: () => void;
  onPick: () => void;
  onDone: () => void;
};

export function CameraControls({
  photoCount,
  canShoot,
  canPick,
  isLeaving,
  onShoot,
  onPick,
  onDone,
}: CameraControlsProps) {
  const text = Localization.newIssue;
  const canFinish = photoCount > 0 && !isLeaving;

  return (
    <View style={styles.row}>
      <View style={styles.side}>
        <Pressable
          onPress={onPick}
          disabled={!canPick}
          style={({ pressed }) => [styles.gallery, (pressed || !canPick) && styles.dimmed]}
          accessibilityRole="button"
          accessibilityLabel={text.gallery}
          accessibilityState={{ disabled: !canPick }}
        >
          <IconSymbol name="photo.on.rectangle" size={24} color={BrandColors.white} />
          <ThemedText type="caption" style={styles.galleryText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {text.gallery}
          </ThemedText>
        </Pressable>
      </View>

      <Pressable
        onPress={onShoot}
        disabled={!canShoot}
        style={({ pressed }) => [styles.shutter, (pressed || !canShoot) && styles.dimmed]}
        accessibilityRole="button"
        accessibilityLabel={text.takePhoto}
        accessibilityState={{ disabled: !canShoot }}
      >
        <View style={styles.shutterCenter} />
      </Pressable>

      <View style={styles.side}>
        <Pressable
          onPress={onDone}
          disabled={!canFinish}
          style={({ pressed }) => [styles.done, (pressed || !canFinish) && styles.dimmed]}
          accessibilityRole="button"
          accessibilityLabel={text.done}
          accessibilityValue={{ text: text.photoCount(photoCount, MAX_ISSUE_PHOTOS) }}
          accessibilityState={{ disabled: !canFinish, busy: isLeaving }}
        >
          {isLeaving ? (
            <ActivityIndicator color={BrandColors.oxfordBlue} />
          ) : (
            <ThemedText type="button" style={styles.doneText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {photoCount > 0 ? `${text.done} (${photoCount})` : text.done}
            </ThemedText>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    width: '100%',
    maxWidth: MAX_WIDTH,
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  side: {
    flex: 1,
    alignItems: 'center',
  },
  gallery: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xxs,
  },
  galleryText: {
    color: BrandColors.white,
  },
  shutter: {
    width: SHUTTER_SIZE,
    height: SHUTTER_SIZE,
    padding: Spacing.xs,
    borderWidth: Spacing.xs,
    borderColor: BrandColors.white,
    borderRadius: BorderRadius.full,
  },
  shutterCenter: {
    flex: 1,
    borderRadius: BorderRadius.full,
    backgroundColor: BrandColors.white,
  },
  done: {
    minWidth: 80,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.sm,
    borderCurve: 'continuous',
    backgroundColor: BrandColors.orangeWeb,
  },
  doneText: {
    color: BrandColors.oxfordBlue,
    textAlign: 'center',
  },
  dimmed: {
    opacity: 0.5,
  },
});
