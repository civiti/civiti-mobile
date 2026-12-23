import { useRouter } from 'expo-router';

import { AuthoritySheet } from '@/components/authority-sheet';
import { useIssueEdit } from '@/store/issue-edit-context';

export default function EditAuthoritiesScreen() {
  const router = useRouter();
  const { draft, dispatch } = useIssueEdit();

  return (
    <AuthoritySheet
      draft={draft}
      onChange={(authorities) => dispatch({ type: 'authoritiesEdited', authorities })}
      onDone={() => router.back()}
    />
  );
}
