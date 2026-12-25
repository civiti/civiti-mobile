import { Redirect, Stack } from 'expo-router';

import { useAuth } from '@/store/auth-context';
import { IssueDraftProvider } from '@/store/issue-draft-context';

export default function NewIssueLayout() {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (!user) return <Redirect href={{ pathname: '/login', params: { next: 'new-issue' } }} />;

  return (
    <IssueDraftProvider key={user.id} userId={user.id}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        {/* iOS would otherwise take a drag on the map for a swipe back. The edge still works. */}
        <Stack.Screen name="place" options={{ fullScreenGestureEnabled: false }} />
        <Stack.Screen name="details" />
        <Stack.Screen name="authorities" options={{ presentation: 'modal' }} />
        <Stack.Screen name="success" options={{ gestureEnabled: false, animation: 'fade' }} />
      </Stack>
    </IssueDraftProvider>
  );
}
