import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { apiClient } from '@/services/api-client';
import { getSession } from '@/services/auth';
import { AuthProvider } from '@/store/auth-context';

const mockAuth = { tell: (_event: string, _session: object | null) => undefined as unknown };
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/services/auth', () => ({
  getSession: jest.fn(),
  onAuthStateChange: (listener: typeof mockAuth.tell) => {
    mockAuth.tell = listener;
    return { data: { subscription: { unsubscribe: jest.fn() } } };
  },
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

it('loads them once more, for nobody, when the session ends', async () => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const session = { access_token: 'token', user: { id: 'u1' } };
  jest.mocked(getSession).mockResolvedValue({ data: { session }, error: null } as never);
  const asked: string[] = [];
  globalThis.fetch = jest.fn(async (_url, init) => {
    const who = init.headers.Authorization ? 'signed in' : 'anonymous';
    asked.push(who);
    return { ok: true, status: 200, text: async () => JSON.stringify(who) };
  }) as never;
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  await render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Issues />
      </AuthProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByText('signed in')).toBeTruthy();
  client.setQueryData(['user', 'profile'], { displayName: 'Ana' });

  asked.length = 0;
  await act(async () => mockAuth.tell('SIGNED_OUT', null));
  expect(await screen.findByText('anonymous')).toBeTruthy();
  expect(asked).toEqual(['anonymous']);
  expect(client.getQueryData(['user', 'profile'])).toBeUndefined();
});

it('forgets what belongs to one account when another one signs in over it', async () => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const sessionOf = (id: string) => ({ access_token: id, user: { id } });
  jest.mocked(getSession).mockResolvedValue({ data: { session: sessionOf('ana') }, error: null } as never);
  globalThis.fetch = jest.fn(async (_url, init) => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(init.headers.Authorization ?? 'nobody'),
  })) as never;
  function Profile() {
    const { data } = useQuery({
      queryKey: ['user', 'profile'],
      queryFn: () => apiClient<string>('/user/profile', { authOptional: true }),
      staleTime: 300_000,
    });
    return <Text>{data ?? 'loading'}</Text>;
  }
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}>
      <AuthProvider>
        <Issues />
      </AuthProvider>
    </QueryClientProvider>,
  );
  await screen.findByText('Bearer ana');
  await screen.unmount();

  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  client.setQueryData(['user', 'profile'], 'profile of ana');
  // A report that was opened before: it says whether Ana voted.
  client.setQueryData(['issues', 'opened'], 'vote of ana');
  await render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Profile />
      </AuthProvider>
    </QueryClientProvider>,
  );
  await act(async () => undefined);
  expect(screen.getByText('profile of ana')).toBeTruthy();
  await act(async () => mockAuth.tell('SIGNED_IN', sessionOf('ion')));
  expect(await screen.findByText('Bearer ion')).toBeTruthy();
  expect(client.getQueryData(['issues', 'opened'])).toBeUndefined();
});
