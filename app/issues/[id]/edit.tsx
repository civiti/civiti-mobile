import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErrorState } from '@/components/error-state';
import { PhotoGrid } from '@/components/photo-grid';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Localization } from '@/constants/localization';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { MAX_ISSUE_PHOTOS, MIN_ISSUE_DESCRIPTION_LENGTH } from '@/constants/validation';
import { useEditPhotoUpload } from '@/hooks/use-edit-photo-upload';
import { useIssueDetail } from '@/hooks/use-issue-detail';
import { useUpdateIssue } from '@/hooks/use-update-issue';
import { useThemeColor } from '@/hooks/use-theme-color';
import { ApiError } from '@/services/errors';
import type { IssueDetailResponse } from '@/types/issues';
import { buildUpdateRequest, getPhotoUrls } from '@/utils/build-update-request';
import { getErrorMessage } from '@/utils/error-message';

const TITLE_MAX = 200;
const DESCRIPTION_MAX = 2000;

export default function EditIssueScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const background = useThemeColor({}, 'background');
  const surface = useThemeColor({}, 'surface');
  const border = useThemeColor({}, 'border');
  const textColor = useThemeColor({}, 'text');
  const textSecondary = useThemeColor({}, 'textSecondary');
  const errorColor = useThemeColor({}, 'error');
  const accent = useThemeColor({}, 'accent');

  const { data: issue, isFetching, refetch: refetchDetail } = useIssueDetail(id);

  // The version the form was filled from, and that a save replaces. A refetch
  // while the user is typing must not change it.
  const [base, setBase] = useState<IssueDetailResponse | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);

  // Validation
  const [titleError, setTitleError] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);

  // Photo upload
  const {
    isUploading,
    error: uploadError,
    clearError: clearUploadError,
    pickFromCamera,
    pickFromGallery,
    removePhoto,
    markPhotosSent,
    remainingSlots,
  } = useEditPhotoUpload(photoUrls, setPhotoUrls);

  // Mutations
  const {
    mutate: updateIssue,
    isPending,
    isError: isMutationError,
    error: mutationError,
    reset: clearMutationError,
  } = useUpdateIssue(id);

  // Fill the form once. Waits for a running fetch, because the server refuses
  // an edit that starts from an outdated copy.
  if (issue && !base && !isFetching) {
    setBase(issue);
    setTitle(issue.title ?? '');
    setDescription(issue.description ?? '');
    setPhotoUrls(getPhotoUrls(issue));
  }

  const validate = useCallback((): boolean => {
    let valid = true;
    if (!title.trim()) {
      setTitleError(Localization.myIssues.titleRequired);
      valid = false;
    } else {
      setTitleError(null);
    }
    if (description.trim().length < MIN_ISSUE_DESCRIPTION_LENGTH) {
      setDescriptionError(Localization.myIssues.descriptionTooShort(MIN_ISSUE_DESCRIPTION_LENGTH));
      valid = false;
    } else {
      setDescriptionError(null);
    }
    return valid;
  }, [title, description]);

  const reload = useCallback(async () => {
    const { isSuccess, error } = await refetchDetail();
    if (isSuccess) {
      clearMutationError();
      setBase(null);
    } else {
      Alert.alert(getErrorMessage(error));
    }
  }, [refetchDetail, clearMutationError]);

  const save = useCallback(() => {
    if (!base) return;
    markPhotosSent();
    updateIssue(
      buildUpdateRequest(base, {
        title: title.trim(),
        description: description.trim(),
        photoUrls,
      }),
      {
        onSuccess: () => {
          Alert.alert(Localization.myIssues.saveSuccess);
          router.back();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.code === 'ISSUE_EDIT_CONFLICT') {
            Alert.alert(Localization.myIssues.saveError, Localization.myIssues.conflictMessage, [
              { text: Localization.actions.cancel, style: 'cancel' },
              { text: Localization.myIssues.reload, onPress: () => void reload() },
            ]);
          } else {
            Alert.alert(Localization.myIssues.saveError, getErrorMessage(err));
          }
        },
      },
    );
  }, [base, markPhotosSent, updateIssue, title, description, photoUrls, router, reload]);

  const handleSave = useCallback(() => {
    // Defense-in-depth: prevent double-tap
    if (isPending || isUploading) return;

    if (!validate()) return;

    if (base?.status === 'Active') {
      Alert.alert(Localization.myIssues.saveActiveTitle, Localization.myIssues.reviewNoticeActive, [
        { text: Localization.actions.cancel, style: 'cancel' },
        { text: Localization.myIssues.save, onPress: save },
      ]);
    } else {
      save();
    }
  }, [isPending, isUploading, validate, base?.status, save]);

  const atLimit = remainingSlots <= 0;

  // ─── Loading / Error states ─────────────────────────────────

  if (!base) {
    return (
      <View style={[styles.container, { backgroundColor: background }]}>
        {isFetching ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={accent} />
          </View>
        ) : (
          <ErrorState onRetry={refetchDetail} />
        )}
      </View>
    );
  }

  // Saving always sends the issue back for review, so an unchanged one is only
  // worth sending when it was rejected.
  const isUnchanged =
    title.trim() === base.title &&
    description.trim() === base.description &&
    photoUrls.join() === getPhotoUrls(base).join();
  const canSave = !isPending && !isUploading && (!isUnchanged || base.status === 'Rejected');

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Title */}
        <View style={styles.fieldGroup}>
          <ThemedText type="label">{Localization.myIssues.titleLabel}</ThemedText>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: surface,
                borderColor: titleError ? errorColor : border,
                color: textColor,
              },
            ]}
            value={title}
            onChangeText={(text) => {
              setTitle(text);
              if (titleError) setTitleError(null);
            }}
            placeholder={Localization.myIssues.titlePlaceholder}
            placeholderTextColor={textSecondary}
            maxLength={TITLE_MAX}
            accessibilityLabel={Localization.myIssues.titleLabel}
          />
          {titleError ? (
            <ThemedText type="caption" style={{ color: errorColor }}>
              {titleError}
            </ThemedText>
          ) : null}
          <ThemedText type="caption" style={{ color: textSecondary, fontVariant: ['tabular-nums'] }}>
            {title.length}/{TITLE_MAX}
          </ThemedText>
        </View>

        {/* Description */}
        <View style={styles.fieldGroup}>
          <ThemedText type="label">{Localization.myIssues.descriptionLabel}</ThemedText>
          <TextInput
            style={[
              styles.input,
              styles.textarea,
              {
                backgroundColor: surface,
                borderColor: descriptionError ? errorColor : border,
                color: textColor,
              },
            ]}
            value={description}
            onChangeText={(text) => {
              setDescription(text);
              if (descriptionError) setDescriptionError(null);
            }}
            placeholder={Localization.myIssues.descriptionPlaceholder}
            placeholderTextColor={textSecondary}
            maxLength={DESCRIPTION_MAX}
            multiline
            textAlignVertical="top"
            accessibilityLabel={Localization.myIssues.descriptionLabel}
          />
          {descriptionError ? (
            <ThemedText type="caption" style={{ color: errorColor }}>
              {descriptionError}
            </ThemedText>
          ) : null}
          <ThemedText type="caption" style={{ color: textSecondary, fontVariant: ['tabular-nums'] }}>
            {description.length}/{DESCRIPTION_MAX}
          </ThemedText>
        </View>

        {/* Photos */}
        <View style={styles.fieldGroup}>
          <ThemedText type="label">{Localization.myIssues.photosLabel}</ThemedText>

          {/* Add photos zone */}
          <View
            style={[
              styles.dropZone,
              {
                borderColor: border,
                backgroundColor: surface,
              },
            ]}
          >
            <IconSymbol name="camera.fill" size={32} color={textSecondary} />
            <ThemedText type="caption" style={{ color: textSecondary }}>
              {Localization.myIssues.addPhotos}
            </ThemedText>

            <View style={styles.buttonRow}>
              <Button
                variant="secondary"
                size="small"
                title={Localization.myIssues.camera}
                onPress={pickFromCamera}
                disabled={atLimit || isUploading}
                style={styles.pickButton}
              />
              <Button
                variant="secondary"
                size="small"
                title={Localization.myIssues.gallery}
                onPress={pickFromGallery}
                disabled={atLimit || isUploading}
                style={styles.pickButton}
              />
            </View>
          </View>

          {/* Photo count */}
          <ThemedText type="caption" style={{ color: textSecondary }}>
            {Localization.myIssues.photoCount(photoUrls.length, MAX_ISSUE_PHOTOS)}
          </ThemedText>

          {/* Upload indicator */}
          {isUploading ? (
            <View style={styles.uploadingRow}>
              <ActivityIndicator size="small" color={accent} />
              <ThemedText type="caption" style={{ color: textSecondary }}>
                {Localization.myIssues.uploading}
              </ThemedText>
            </View>
          ) : null}

          {/* Upload error */}
          {uploadError ? (
            <Pressable
              onPress={clearUploadError}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityHint={Localization.actions.close}
            >
              <ThemedText type="caption" style={{ color: errorColor }}>
                {uploadError}
              </ThemedText>
            </Pressable>
          ) : null}

          {/* Photo grid */}
          {photoUrls.length > 0 ? <PhotoGrid urls={photoUrls} onRemove={removePhoto} /> : null}
        </View>

        <ThemedText type="caption" style={{ color: textSecondary }}>
          {base.status === 'Active'
            ? Localization.myIssues.reviewNoticeActive
            : Localization.myIssues.reviewNotice}
        </ThemedText>

        {/* Mutation error */}
        {isMutationError ? (
          <ThemedText type="caption" style={{ color: errorColor }}>
            {getErrorMessage(mutationError, Localization.myIssues.saveError)}
          </ThemedText>
        ) : null}
      </ScrollView>

      {/* Bottom bar */}
      <View
        style={[
          styles.bottomBar,
          {
            backgroundColor: surface,
            borderTopColor: border,
            paddingBottom: Math.max(insets.bottom, Spacing.lg),
          },
        ]}
      >
        <Button
          title={isPending ? Localization.myIssues.saving : Localization.myIssues.saveChanges}
          variant="primary"
          onPress={handleSave}
          disabled={!canSave}
          isLoading={isPending}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing['2xl'],
    paddingBottom: Spacing['4xl'],
  },
  fieldGroup: {
    gap: Spacing.sm,
  },
  input: {
    height: 48,
    borderRadius: BorderRadius.sm,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    fontSize: 16,
  },
  textarea: {
    height: 160,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
  },
  dropZone: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing['2xl'],
    borderWidth: 2,
    borderRadius: BorderRadius.md,
    borderCurve: 'continuous',
    ...Platform.select({
      ios: { borderStyle: 'dashed' as const },
      android: { borderStyle: 'solid' as const },
    }),
  },
  buttonRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  pickButton: {
    minWidth: 100,
  },
  uploadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  bottomBar: {
    padding: Spacing.lg,
    borderTopWidth: 1,
  },
});
