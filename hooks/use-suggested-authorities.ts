import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { Localization } from '@/constants/localization';
import { getSuggestedAuthorities } from '@/services/authorities';
import { getProblemType, type DraftAuthority, type IssueDraft } from '@/store/issue-draft';
import type { AuthorityListResponse, GetSuggestedAuthoritiesParams } from '@/types/authorities';

/** Who usually handles a problem in a sector. Waits until the kind of problem is known. */
export function useSuggestedAuthorities(params: GetSuggestedAuthoritiesParams) {
  return useQuery({
    queryKey: ['authorities', 'suggested', params],
    queryFn: () => getSuggestedAuthorities(params),
    staleTime: 5 * 60 * 1000,
    enabled: params.problemType != null || params.category != null,
  });
}

export function toDraftAuthority({ id, name, email }: AuthorityListResponse): DraftAuthority {
  return {
    authorityId: id,
    name: name ?? Localization.authority.defaultName,
    email: email ?? '',
  };
}

const isSameChoice = (a: DraftAuthority[], b: DraftAuthority[]) =>
  a.length === b.length && a.every(({ authorityId }, i) => authorityId === b[i].authorityId);

/**
 * Keeps the authorities of a draft in step with its category and sector, until the
 * user changes the list. `onSuggest` must be stable.
 */
export function useFollowSuggestions(
  draft: IssueDraft,
  onSuggest: (authorities: DraftAuthority[]) => void,
) {
  const { authorities, hasEditedAuthorities } = draft;
  const { data, isLoading, isError, refetch } = useSuggestedAuthorities({
    district: draft.place?.district ?? '',
    problemType: getProblemType(draft),
    category: draft.fields.category,
  });

  const proposed = useMemo(
    () => data?.filter(({ preselected }) => preselected).map(toDraftAuthority),
    [data],
  );
  const isOutdated =
    !hasEditedAuthorities && proposed != null && !isSameChoice(proposed, authorities);

  useEffect(() => {
    if (isOutdated && proposed) onSuggest(proposed);
  }, [isOutdated, proposed, onSuggest]);

  return {
    /** The list in the draft is about to change. */
    isChoosing: isOutdated || (isLoading && !hasEditedAuthorities),
    hasFailed: isError && !hasEditedAuthorities,
    retry: refetch,
  };
}
