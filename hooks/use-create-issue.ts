import { useMutation, useQueryClient } from '@tanstack/react-query';

import { createIssue } from '@/services/issues';

/** `onBeforeSend` ends before the report goes out. Until then it already counts as pending. */
export function useCreateIssue({ onBeforeSend }: { onBeforeSend: () => Promise<void> }) {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: onBeforeSend,
    mutationFn: createIssue,
    onError: (error) => console.warn('[useCreateIssue] Mutation failed:', error),
    // Also after an error: the report may have arrived even when no answer did,
    // and the user is told to look for it in the list.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['user', 'issues'] });
    },
  });
}
