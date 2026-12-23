import { router } from 'expo-router';
import { useEffect } from 'react';

import { AuthoritySheet } from '@/components/authority-sheet';
import { useIssueDraft } from '@/store/issue-draft-context';

export default function AuthoritiesScreen() {
  const { draft, isLoading, editAuthorities } = useIssueDraft();

  // Only a link opens this screen without a place. Details knows what is missing.
  const isTooEarly = !isLoading && !draft.place;
  useEffect(() => {
    if (isTooEarly) router.dismissTo('/new-issue/details');
  }, [isTooEarly]);

  if (!draft.place) return null;
  return <AuthoritySheet draft={draft} onChange={editAuthorities} onDone={() => router.back()} />;
}
