import { Alert } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { Localization } from '@/constants/localization';
import { ApiError } from '@/services/errors';
import { confirmEmailSent } from '@/services/issues';
import { getErrorMessage } from '@/utils/error-message';

export function useEmailTracking(issueId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => confirmEmailSent(issueId),

    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['issues', 'detail', issueId] });
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      Alert.alert(Localization.email.sentSuccess);
    },

    onError: (err) => {
      console.warn('[email] Failed to confirm email sent for issue', issueId, err);
      // The server counts one email per hour for a report, and a report has several authorities.
      const isCountedAlready = err instanceof ApiError && err.status === 429;
      Alert.alert(isCountedAlready ? Localization.email.sentNotCounted : getErrorMessage(err));
    },
  });
}
