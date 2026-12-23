import { Redirect, useRouter } from 'expo-router';

import { PlacePicker } from '@/components/place-picker';
import { getStartPosition } from '@/store/issue-draft';
import { useIssueDraft } from '@/store/issue-draft-context';

export default function PlaceScreen() {
  const router = useRouter();
  const { draft, isLoading, setPlace } = useIssueDraft();

  if (isLoading) return null;
  if (draft.photos.length === 0) return <Redirect href="/new-issue" />;

  return (
    <PlacePicker
      initialPlace={draft.place}
      startPosition={getStartPosition(draft.photos)}
      onConfirm={(place) => {
        setPlace(place);
        router.navigate('/new-issue/details');
      }}
      onBack={() => router.back()}
    />
  );
}
