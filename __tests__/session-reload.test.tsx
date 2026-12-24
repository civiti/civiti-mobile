import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { apiClient } from '@/services/api-client';
import { getSession } from '@/services/auth';
import { AuthProvider } from '@/store/auth-context';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/services/auth', () => ({
  getSession: jest.fn(),
  onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
}));

const after = <T,>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

/** Shows who the server thought was asking. */
function Issues() {
  const { data } = useQuery({
    queryKey: ['issues', 'detail', 'issue-1'],
    queryFn: () => apiClient<string>('/issues/issue-1', { authOptional: true }),
    staleTime: 30_000,
  });
  return <Text>{data ?? 'loading'}</Text>;
}

it.each([
  ['while the first request is running', 20, 100],
  ['after the first answer', 100, 20],
])('loads the issues again when the session arrives %s', async (_name, sessionMs, serverMs) => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest
    .mocked(getSession)
    .mockReturnValue(
      after(sessionMs, { data: { session: { access_token: 'token', user: { id: 'u1' } } }, error: null }) as never,
    );
  globalThis.fetch = jest.fn((_url, init) =>
    after(serverMs, {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(init.headers.Authorization ? 'signed in' : 'anonymous'),
    }),
  ) as never;

  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}>
      <AuthProvider>
        <Issues />
      </AuthProvider>
    </QueryClientProvider>,
  );

  expect(await screen.findByText('signed in')).toBeTruthy();
});
