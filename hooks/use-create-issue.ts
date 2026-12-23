import { useMutation, useQueryClient } from '@tanstack/react-query';

import { createIssue } from '@/services/issues';

export function useCreateIssue() {
  const queryClient = useQueryClient();

  return useMutation({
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
