import { useRouter } from 'expo-router';

import { PlacePicker } from '@/components/place-picker';
import { useIssueEdit } from '@/store/issue-edit-context';

export default function EditPlaceScreen() {
  const router = useRouter();
  const { draft, dispatch } = useIssueEdit();

  return (
    <PlacePicker
      initialPlace={draft.place}
      onConfirm={(place) => {
        dispatch({ type: 'placeSet', place });
        router.back();
      }}
      onBack={() => router.back()}
    />
  );
}
