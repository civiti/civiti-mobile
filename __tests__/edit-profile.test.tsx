import { fireEvent, render, screen } from '@testing-library/react-native';

import EditProfileScreen from '@/app/edit-profile';
import { Localization } from '@/constants/localization';

const mockSave = jest.fn();
let mockProfile: { data: object; isLoading: boolean; isError: boolean };

jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@tanstack/react-query', () => ({
  useMutation: () => ({ mutate: mockSave, isPending: false }),
  useQueryClient: () => ({}),
}));
jest.mock('@/hooks/use-profile', () => ({ useProfile: () => mockProfile }));
jest.mock('@/components/loading-skeleton', () => ({ LoadingSkeleton: () => null }));
jest.mock('@/services/user', () => ({ updateUserProfile: jest.fn() }));

const { defaultCounty, defaultCity } = Localization.register;

it.each([
  ['keeps a place chosen on the website', 'Cluj', 'Cluj-Napoca', 'Cluj', 'Cluj-Napoca'],
  ['fills in București when there is no place yet', null, null, defaultCounty, defaultCity],
])('%s', async (_name, county, city, savedCounty, savedCity) => {
  mockSave.mockClear();
  mockProfile = {
    data: { displayName: 'Ana', county, city, district: null, residenceType: null },
    isLoading: false,
    isError: false,
  };
  await render(<EditProfileScreen />);
  expect(screen.getAllByDisplayValue(savedCity).length).toBeGreaterThan(0);
  // Only București has sectors.
  expect(screen.queryAllByText('Sector 1')).toHaveLength(savedCity === defaultCity ? 1 : 0);

  await fireEvent.press(screen.getByText(Localization.editProfile.saveButton));
  expect(mockSave).toHaveBeenCalledWith(
    expect.objectContaining({ displayName: 'Ana', county: savedCounty, city: savedCity }),
  );
});
