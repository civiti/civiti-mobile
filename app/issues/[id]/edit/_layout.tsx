import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet } from 'react-native';

import { ErrorState } from '@/components/error-state';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedView } from '@/components/themed-view';
import { Localization } from '@/constants/localization';
import { useIssueDetail } from '@/hooks/use-issue-detail';
import { useThemeColor } from '@/hooks/use-theme-color';
import { IssueEditProvider } from '@/store/issue-edit-context';
import type { IssueDetailResponse } from '@/types/issues';
import { getErrorMessage } from '@/utils/error-message';

// A link to one of the other screens still has the form below it.
export const unstable_settings = {
  anchor: 'index',
};

export default function EditIssueLayout() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const accent = useThemeColor({}, 'accent');
  const { data: issue, isFetching, refetch } = useIssueDetail(id);

  // The version the form was filled from. A refetch while the user is typing must
  // not change it. The first one waits for a running fetch, because the server
  // refuses an edit that starts from an outdated copy.
  const [base, setBase] = useState<IssueDetailResponse | null>(null);
  if (issue && !base && !isFetching) setBase(issue);

  const reload = async () => {
    const { isSuccess, data, error } = await refetch();
    if (isSuccess) setBase(data);
    else Alert.alert(getErrorMessage(error));
  };

  if (!base) {
    return (
      <ThemedView style={styles.screen}>
        <ScreenHeader title={Localization.myIssues.editTitle} onBack={() => router.back()} />
        {isFetching ? (
          <ActivityIndicator style={styles.screen} size="large" color={accent} />
        ) : (
          <ErrorState onRetry={() => void refetch()} />
        )}
      </ThemedView>
    );
  }

  return (
    <IssueEditProvider key={base.updatedAt} issue={base} reload={() => void reload()}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        {/* iOS would otherwise take a drag on the map for a swipe back. The edge still works. */}
        <Stack.Screen name="place" options={{ fullScreenGestureEnabled: false }} />
        <Stack.Screen name="authorities" options={{ presentation: 'modal' }} />
      </Stack>
    </IssueEditProvider>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
});
