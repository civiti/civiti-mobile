import { useMutation, useQueryClient } from '@tanstack/react-query';

import { updateUserIssue } from '@/services/user';
import type { UpdateIssueRequest } from '@/types/issues';

export function useUpdateIssue(id: string) {
  const queryClient = useQueryClient();

  const { mutate, mutateAsync, isPending, isError, error, isSuccess, reset } = useMutation({
    mutationFn: (data: UpdateIssueRequest) => updateUserIssue(id, data),
    onSuccess: (updated) => {
      // The next edit must start from this version, or the server refuses it
      queryClient.setQueryData(['issues', 'detail', id], updated);
      queryClient.invalidateQueries({ queryKey: ['user', 'issues'] });
      queryClient.invalidateQueries({ queryKey: ['issues'] });
    },
    onError: (error) => {
      console.warn('[useUpdateIssue] Mutation failed:', error);
      // The server may have saved it even when no answer arrived
      queryClient.invalidateQueries({ queryKey: ['issues', 'detail', id] });
    },
  });

  return { mutate, mutateAsync, isPending, isError, error, isSuccess, reset };
}
