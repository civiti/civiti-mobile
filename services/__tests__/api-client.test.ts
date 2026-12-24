import { Localization } from '@/constants/localization';
import { apiClient, setTokenGetter } from '@/services/api-client';
import { getIssueComments } from '@/services/comments';
import { ApiError, NetworkError } from '@/services/errors';

const fetchMock = jest.fn();
const realFetch = globalThis.fetch;

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  globalThis.fetch = realFetch;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function respond(status: number, body: string, statusText = '') {
  fetchMock.mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText,
    text: async () => body,
  });
}

const get = () => apiClient('/issues', { authenticated: false });

it('returns the parsed body', async () => {
  respond(200, '{"items":[]}');
  await expect(get()).resolves.toEqual({ items: [] });
});

it.each([200, 204])('accepts an empty %i response', async (status) => {
  respond(status, '');
  await expect(get()).resolves.toBeUndefined();
});

it('passes on the reason the server gives', async () => {
  respond(400, '{"error":"Descrierea este prea scurtă","requestId":"r1"}');
  const error = await get().catch((e) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({
    status: 400,
    message: 'Descrierea este prea scurtă',
    requestId: 'r1',
  });
});

it('falls back to the status text when the error is not JSON', async () => {
  respond(502, '<html>', 'Bad Gateway');
  await expect(get()).rejects.toMatchObject({ status: 502, message: 'Bad Gateway' });
});

it.each([new TypeError('Network request failed'), new Error('fetch failed')])(
  'reports %p as a connection problem',
  async (cause) => {
    fetchMock.mockRejectedValue(cause);
    await expect(get()).rejects.toBeInstanceOf(NetworkError);
  },
);

it('gives up on a request that never answers', async () => {
  jest.useFakeTimers();
  fetchMock.mockImplementation(
    (_url, { signal }: RequestInit) =>
      new Promise((_resolve, reject) => {
        signal!.addEventListener('abort', () => reject(new Error('Aborted')));
      }),
  );
  const result = expect(get()).rejects.toBeInstanceOf(NetworkError);
  await jest.advanceTimersByTimeAsync(45_000);
  await result;
});

it.each([
  ['"You cannot vote on your own issue"', 'You cannot vote on your own issue'],
  ['{"title":"Account Deleted","status":403,"detail":"This account has been deleted"}', 'This account has been deleted'],
])('reads the reason from %s', async (body, reason) => {
  respond(400, body, 'Bad Request');
  await expect(get()).rejects.toMatchObject({ message: reason });
  expect(Localization.errors.reasons[reason]).toBeTruthy();
});

it('keeps the code of an error', async () => {
  respond(409, '{"error":"changed","code":"ISSUE_EDIT_CONFLICT"}');
  await expect(get()).rejects.toMatchObject({ status: 409, message: 'changed', code: 'ISSUE_EDIT_CONFLICT' });
});

it('keeps the refused fields of a validation error', async () => {
  respond(400, '{"title":"One or more validation errors occurred.","errors":{"District":["required"]}}');
  await expect(get()).rejects.toMatchObject({
    message: 'One or more validation errors occurred.',
    fieldErrors: { District: ['required'] },
  });
});

it('asks for comments as the signed-in user, or without a login', async () => {
  respond(200, '{"items":[]}');
  await getIssueComments('issue-1');
  setTokenGetter(() => 'token');
  await getIssueComments('issue-1');
  setTokenGetter(null);
  expect(fetchMock.mock.calls.map(([, init]) => init.headers.Authorization)).toEqual([undefined, 'Bearer token']);
});
