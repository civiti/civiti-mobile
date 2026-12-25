import { getRecentActivities, getUserActivities } from '@/services/activity';
import { apiClient } from '@/services/api-client';
import { ActivityType } from '@/types/enums';

jest.mock('@/services/api-client', () => ({ apiClient: jest.fn() }));

it.each([
  ['recent', getRecentActivities],
  ['own', getUserActivities],
])('gives %s activities the types that their icons are chosen by', async (_name, load) => {
  // As the server sends them.
  jest.mocked(apiClient).mockResolvedValue({ items: [{ type: 'newSupporters' }, { type: 'newComment' }] });
  const { items } = await load();
  expect(items?.map((item) => item.type)).toEqual([ActivityType.NewSupporters, ActivityType.NewComment]);
});
