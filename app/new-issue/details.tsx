import { router, usePreventRemove } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DetailsAutofill } from '@/components/new-issue/details-autofill';
import { DetailsPhotos } from '@/components/new-issue/details-photos';
import { ReportForm, type ReportFormHandle } from '@/components/report-form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Localization } from '@/constants/localization';
import { Spacing } from '@/constants/spacing';
import { useAnnouncement } from '@/hooks/use-announcement';
import { useCreateIssue } from '@/hooks/use-create-issue';
import { useEnhanceText } from '@/hooks/use-enhance-text';
import { useNavigateWhenFocused } from '@/hooks/use-navigate-when-focused';
import { useFollowSuggestions } from '@/hooks/use-suggested-authorities';
import { useThemeColor } from '@/hooks/use-theme-color';
import { ApiError, AuthError } from '@/services/errors';
import type { DraftFields } from '@/store/issue-draft';
import { useIssueDraft } from '@/store/issue-draft-context';
import { buildCreateRequest, getDraftGaps } from '@/utils/build-create-request';
import { closeKeyboard } from '@/utils/close-keyboard';
import { getErrorMessage } from '@/utils/error-message';

const text = Localization.newIssue;

const UNSURE_FAILURE = { message: text.sendUnsure, isUnsure: true };

/**
 * The report was clearly not taken: the server said so, or it never went out because
 * nobody is signed in. After anything else it may have arrived.
 */
const isRefusal = (error: Error) =>
  error instanceof AuthError ||
  (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408);

export default function DetailsScreen() {
  const { draft, isLoading } = useIssueDraft();

  // A link or a damaged draft can open this screen too early.
  const missingScreen =
    draft.photos.length === 0 ? '/new-issue' : !draft.place ? '/new-issue/place' : null;
  useEffect(() => {
    // Goes back when that screen is already open, so there is never a second one.
    if (!isLoading && missingScreen) router.dismissTo(missingScreen);
  }, [isLoading, missingScreen]);

  if (isLoading || missingScreen) return <ThemedView style={styles.empty} />;
  return <DetailsForm />;
}

function DetailsForm() {
  const errorColor = useThemeColor({}, 'error');
  const {
    draft,
    editFields,
    replaceTexts,
    restoreTexts,
    suggestAuthorities,
    isAutofilling,
    stopAutofill,
    startUploads,
    getUploadState,
    retryUpload,
    markPhotosSent,
    unmarkPhotosSent,
    markArrived,
    finish,
  } = useIssueDraft();
  const suggestions = useFollowSuggestions(draft, suggestAuthorities);

  useEffect(() => startUploads(), [startUploads]);

  const uploadStates = draft.photos.map(getUploadState);
  const isUploading = uploadStates.some((state) => state === 'waiting' || state === 'uploading');
  const hasFailedUpload = !isUploading && uploadStates.includes('failed');
  const retryUploads = () =>
    draft.photos.filter((photo) => getUploadState(photo) === 'failed').forEach(retryUpload);

  const form = useRef<ReportFormHandle>(null);
  const gaps = getDraftGaps(draft);
  if (suggestions.isChoosing) delete gaps.authorities;
  // Shown only after the first try. From then on they follow the text.
  const [hasTriedToSend, setHasTriedToSend] = useState(false);

  // ─── Sending ──────────────────────────────────────────────────

  const { mutate: createIssue, isPending: isSending } = useCreateIssue({
    onBeforeSend: markPhotosSent,
  });
  const allowRemove = usePreventRemove(isSending);
  const navigateWhenFocused = useNavigateWhenFocused();
  // The user is done, so it goes out as soon as nothing is loading anymore.
  const [isSendRequested, setIsSendRequested] = useState(false);
  // Between the tap and the request, while the keyboard closes.
  const isSendCalledOff = useRef(false);
  const callOffSend = () => {
    isSendCalledOff.current = true;
    setIsSendRequested(false);
  };
  // Who asks for a new text wants to read it first.
  if (isSendRequested && isAutofilling) setIsSendRequested(false);
  const isWaitingForPhotos = isSendRequested && isUploading;

  const mayHaveArrived = draft.photos.some((photo) => photo.isSent);
  // Also after the app was closed while it was being sent.
  const [failure, setFailure] = useState<{ message: string; isUnsure: boolean } | null>(
    mayHaveArrived ? UNSURE_FAILURE : null,
  );
  useAnnouncement(failure && failure.message);
  useAnnouncement(hasFailedUpload ? text.uploadFailed : null);
  useAnnouncement(isWaitingForPhotos ? text.sendAfterUpload : null);

  const request = suggestions.isChoosing ? null : buildCreateRequest(draft);
  const canSend = request != null;

  const enhancement = useEnhanceText({
    draft,
    onRequest: callOffSend,
    onReplace: replaceTexts,
    onRestore: restoreTexts,
  });

  const isSent = useRef(false);

  const submit = useEffectEvent(() => {
    // A sent one can still be here, under a screen that was opened in the meantime.
    if (!request || isSending || isSent.current) return;
    createIssue(request, {
      onSuccess: () => {
        isSent.current = true;
        markArrived();
        navigateWhenFocused(() => {
          allowRemove();
          // First closes the screens below, so that nothing leads back to a sent report.
          router.dismissTo('/new-issue');
          router.replace('/new-issue/success');
        });
      },
      onError: (error) => {
        setIsSendRequested(false);
        // This says nothing about an earlier try that may have arrived.
        if (isRefusal(error) && !mayHaveArrived) unmarkPhotosSent();
        if (error instanceof AuthError || (error instanceof ApiError && error.status === 401)) {
          navigateWhenFocused(() => {
            allowRemove();
            router.replace({ pathname: '/login', params: { next: 'new-issue' } });
          });
          return;
        }
        setFailure(
          isRefusal(error)
            ? { message: getErrorMessage(error, text.sendFailed), isUnsure: false }
            : UNSURE_FAILURE,
        );
      },
    });
  });

  useEffect(() => {
    if (isSendRequested && canSend) submit();
  }, [isSendRequested, canSend]);

  // Navigation takes a moment, and an empty draft would show in the meantime.
  useEffect(
    () => () => {
      if (isSent.current) finish();
    },
    [finish],
  );

  const send = async () => {
    setHasTriedToSend(true);
    setFailure(null);
    if (Object.keys(gaps).length > 0) {
      form.current?.showFirstGap(gaps);
      return;
    }
    stopAutofill();
    enhancement.stop();
    retryUploads();
    isSendCalledOff.current = false;
    await closeKeyboard();
    if (!isSendCalledOff.current) setIsSendRequested(true);
  };

  // Someone who still changes something is not done yet. While the keyboard closes, a change
  // is its correction of the last word, and that goes along.
  const change = (fields: Partial<DraftFields>) => {
    setIsSendRequested(false);
    editFields(fields);
  };
  const requestAutofill = () => {
    callOffSend();
    enhancement.stop();
  };
  const openAuthorities = () => {
    callOffSend();
    router.navigate('/new-issue/authorities');
  };
  const retrySuggestions = () => {
    callOffSend();
    void suggestions.retry();
  };

  return (
    <ReportForm
      ref={form}
      title={text.detailsTitle}
      onBack={() => router.back()}
      draft={draft}
      errors={hasTriedToSend ? gaps : {}}
      suggestions={suggestions}
      enhancement={enhancement}
      isAutofilling={isAutofilling}
      isLocked={isSending}
      onFieldsChange={change}
      onChangePlace={() => router.dismissTo('/new-issue/place')}
      onChangeAuthorities={openAuthorities}
      onRetrySuggestions={retrySuggestions}
      messages={
        failure || hasFailedUpload || isWaitingForPhotos ? (
          <>
            {failure ? (
              <ThemedText
                type="caption"
                style={{ color: errorColor }}
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
              >
                {failure.message}
              </ThemedText>
            ) : null}
            {failure?.isUnsure ? (
              <Button
                variant="secondary"
                title={text.viewMyIssues}
                onPress={() => router.dismissTo('/my-issues')}
              />
            ) : null}
            {hasFailedUpload ? (
              <View style={styles.uploadFailed}>
                <ThemedText
                  type="caption"
                  style={[styles.uploadFailedText, { color: errorColor }]}
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                >
                  {text.uploadFailed}
                </ThemedText>
                <Button
                  variant="secondary"
                  size="small"
                  title={Localization.actions.retry}
                  hitSlop={Spacing.xs}
                  onPress={retryUploads}
                />
              </View>
            ) : null}
            {isWaitingForPhotos ? (
              <ThemedText type="caption" accessibilityLiveRegion="polite">
                {text.sendAfterUpload}
              </ThemedText>
            ) : null}
          </>
        ) : null
      }
      button={
        <Button
          title={isWaitingForPhotos ? text.uploadingPhotos : text.send}
          onPress={() => void send()}
          disabled={isWaitingForPhotos}
          isLoading={isSending || (isSendRequested && !isUploading && suggestions.isChoosing)}
        />
      }
    >
      <DetailsPhotos onChange={() => router.dismissTo('/new-issue')} />
      <DetailsAutofill onRequest={requestAutofill} />
    </ReportForm>
  );
}

const styles = StyleSheet.create({
  empty: {
    flex: 1,
  },
  uploadFailed: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  // With less room than this, for example in large text, the button goes below.
  uploadFailedText: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 140,
  },
});
