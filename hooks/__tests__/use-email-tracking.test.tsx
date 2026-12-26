import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Alert } from 'react-native';

import { Localization } from '@/constants/localization';
import { useEmailTracking } from '@/hooks/use-email-tracking';
import { ApiError, NetworkError } from '@/services/errors';
import { confirmEmailSent } from '@/services/issues';

jest.mock('@/services/issues', () => ({ confirmEmailSent: jest.fn() }));

it.each<[string, Error | null, string]>([
  ['thanks for an email that was counted', null, Localization.email.sentSuccess],
  ['thanks for the email to a second authority too', new ApiError(429, ''), Localization.email.sentNotCounted],
  ['explains a real failure', new NetworkError(), Localization.errors.noConnection],
])('%s', async (_name, error, message) => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  if (error) jest.mocked(confirmEmailSent).mockRejectedValue(error);
  else jest.mocked(confirmEmailSent).mockResolvedValue(undefined as never);

  const client = new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = await renderHook(() => useEmailTracking('issue-1'), { wrapper });
  await act(async () => result.current.mutateAsync().catch(() => undefined));
  expect(alert).toHaveBeenLastCalledWith(message);
});
