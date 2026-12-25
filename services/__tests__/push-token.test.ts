import { isTokenRegistered, registerPushTokenWithBackend } from '@/services/notifications';

jest.mock('expo-notifications', () => ({}));
jest.mock('@/services/api-client', () => ({ apiClient: jest.fn(async () => ({ success: true })) }));

it('registers the phone for one user only, so another account on it registers again', async () => {
  expect(await isTokenRegistered('ana')).toBe(false);
  await registerPushTokenWithBackend('token', 'ana');
  expect(await isTokenRegistered('ana')).toBe(true);
  expect(await isTokenRegistered('ion')).toBe(false);
});
