import { usePreventRemove, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, View } from 'react-native';

import { PhotoGrid } from '@/components/photo-grid';
import { ReportForm, type ReportFormHandle } from '@/components/report-form';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Localization } from '@/constants/localization';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { MAX_ISSUE_PHOTOS } from '@/constants/validation';
import { useEditPhotoUpload } from '@/hooks/use-edit-photo-upload';
import { useEnhanceText } from '@/hooks/use-enhance-text';
import { useNavigateWhenFocused } from '@/hooks/use-navigate-when-focused';
import { useFollowSuggestions } from '@/hooks/use-suggested-authorities';
import { useThemeColor } from '@/hooks/use-theme-color';
import { useUpdateIssue } from '@/hooks/use-update-issue';
import { ApiError } from '@/services/errors';
import type { DraftAuthority } from '@/store/issue-draft';
import { useIssueEdit } from '@/store/issue-edit-context';
import { getDraftGaps, type DraftGaps } from '@/utils/build-create-request';
import { buildUpdateRequest, getPhotoUrls, isUnchanged } from '@/utils/build-update-request';
import { getErrorMessage } from '@/utils/error-message';

const text = Localization.myIssues;

export default function EditIssueScreen() {
  const router = useRouter();
  const textSecondary = useThemeColor({}, 'textSecondary');
  const errorColor = useThemeColor({}, 'error');
  const { issue, reload, draft, dispatch } = useIssueEdit();
  const isActive = issue.status === 'Active';

  const [photoUrls, setPhotoUrls] = useState(() => getPhotoUrls(issue));
  const upload = useEditPhotoUpload(photoUrls, setPhotoUrls);
  const { isUploading, markPhotosSent } = upload;

  const suggestAuthorities = useCallback(
    (authorities: DraftAuthority[]) => dispatch({ type: 'authoritiesSuggested', authorities }),
    [dispatch],
  );
  const suggestions = useFollowSuggestions(draft, suggestAuthorities);
  const enhancement = useEnhanceText({
    draft,
    onReplace: (from, to) => dispatch({ type: 'textReplaced', from, to }),
    onRestore: () => dispatch({ type: 'textRestored' }),
  });

  // ─── What is missing ──────────────────────────────────────────

  const form = useRef<ReportFormHandle>(null);
  const [hasTriedToSave, setHasTriedToSave] = useState(false);
  const gaps: DraftGaps = getDraftGaps(draft);
  delete gaps.photos; // they are not in the draft
  const hasNeverHadAuthorities = draft.authorities.length === 0 && !issue.authorities?.length;
  if (hasNeverHadAuthorities || suggestions.isChoosing) delete gaps.authorities;

  // ─── Saving ───────────────────────────────────────────────────

  const { mutate: updateIssue, isPending: isSaving, error: saveError } = useUpdateIssue(issue.id);
  // Nobody would see that it failed once the screen is closed.
  const allowRemove = usePreventRemove(isSaving);
  const navigateWhenFocused = useNavigateWhenFocused();
  // Saving always sends the issue back for review, so an unchanged one is only
  // worth sending when it was rejected.
  const canSave =
    !isUploading &&
    !suggestions.isChoosing &&
    (issue.status === 'Rejected' || !isUnchanged(issue, draft, photoUrls));

  const save = () => {
    const request = buildUpdateRequest(issue, draft, photoUrls);
    if (!request) return;
    markPhotosSent();
    updateIssue(request, {
      onSuccess: () => {
        Alert.alert(text.saveSuccess);
        navigateWhenFocused(() => {
          allowRemove();
          router.back();
        });
      },
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'ISSUE_EDIT_CONFLICT') {
          Alert.alert(text.saveError, text.conflictMessage, [
            { text: Localization.actions.cancel, style: 'cancel' },
            { text: text.reload, onPress: reload },
          ]);
        } else {
          Alert.alert(text.saveError, getErrorMessage(error));
        }
      },
    });
  };

  const askToSave = () => {
    setHasTriedToSave(true);
    if (Object.keys(gaps).length > 0) {
      form.current?.showFirstGap(gaps);
      return;
    }
    // Only what is on the screen now is saved, also after the question.
    enhancement.stop();
    if (isActive) {
      Alert.alert(text.saveActiveTitle, text.reviewNoticeActive, [
        { text: Localization.actions.cancel, style: 'cancel' },
        { text: text.save, onPress: save },
      ]);
    } else {
      save();
    }
  };

  return (
    <ReportForm
      ref={form}
      title={text.editTitle}
      onBack={() => router.back()}
      draft={draft}
      errors={hasTriedToSave ? gaps : {}}
      suggestions={suggestions}
      enhancement={enhancement}
      isLocked={isSaving}
      onFieldsChange={(change) => dispatch({ type: 'fieldEdited', change })}
      onChangePlace={() =>
        router.navigate({ pathname: '/issues/[id]/edit/place', params: { id: issue.id } })
      }
      onChangeAuthorities={() =>
        router.navigate({ pathname: '/issues/[id]/edit/authorities', params: { id: issue.id } })
      }
      onRetrySuggestions={() => void suggestions.retry()}
      messages={
        saveError ? (
          <ThemedText type="caption" style={{ color: errorColor }} accessibilityRole="alert">
            {getErrorMessage(saveError, text.saveError)}
          </ThemedText>
        ) : null
      }
      button={
        <Button
          title={isSaving ? text.saving : text.saveChanges}
          onPress={askToSave}
          disabled={!canSave}
          isLoading={isSaving}
        />
      }
    >
      <ThemedText type="caption" style={{ color: textSecondary }}>
        {isActive ? text.reviewNoticeActive : text.reviewNotice}
      </ThemedText>
      <EditPhotos urls={photoUrls} upload={upload} />
    </ReportForm>
  );
}

function EditPhotos({
  urls,
  upload,
}: {
  urls: string[];
  upload: ReturnType<typeof useEditPhotoUpload>;
}) {
  const border = useThemeColor({}, 'border');
  const surface = useThemeColor({}, 'surface');
  const textSecondary = useThemeColor({}, 'textSecondary');
  const errorColor = useThemeColor({}, 'error');
  const accent = useThemeColor({}, 'accent');
  const { isUploading, error, clearError, pickFromCamera, pickFromGallery, removePhoto } = upload;
  const canAdd = upload.remainingSlots > 0 && !isUploading;

  return (
    <View style={styles.photos}>
      <ThemedText type="label">{Localization.newIssue.photosLabel}</ThemedText>

      <View style={[styles.dropZone, { borderColor: border, backgroundColor: surface }]}>
        <IconSymbol name="camera.fill" size={32} color={textSecondary} />
        <ThemedText type="caption" style={{ color: textSecondary }}>
          {text.addPhotos}
        </ThemedText>
        <View style={styles.buttonRow}>
          <Button
            variant="secondary"
            size="small"
            title={text.camera}
            onPress={pickFromCamera}
            disabled={!canAdd}
            style={styles.pickButton}
          />
          <Button
            variant="secondary"
            size="small"
            title={Localization.newIssue.gallery}
            onPress={pickFromGallery}
            disabled={!canAdd}
            style={styles.pickButton}
          />
        </View>
      </View>

      <ThemedText type="caption" style={{ color: textSecondary }}>
        {Localization.newIssue.photoCount(urls.length, MAX_ISSUE_PHOTOS)}
      </ThemedText>

      {isUploading ? (
        <View style={styles.uploadingRow}>
          <ActivityIndicator size="small" color={accent} />
          <ThemedText type="caption" style={{ color: textSecondary }}>
            {text.uploading}
          </ThemedText>
        </View>
      ) : null}

      {error ? (
        <Pressable
          onPress={clearError}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityHint={Localization.actions.close}
        >
          <ThemedText type="caption" style={{ color: errorColor }}>
            {error}
          </ThemedText>
        </Pressable>
      ) : null}

      {urls.length > 0 ? <PhotoGrid urls={urls} onRemove={removePhoto} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  photos: {
    gap: Spacing.sm,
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
});
