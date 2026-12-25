import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { PrivacyPolicyLink } from '@/components/privacy-policy-link';
import { PRIVACY_POLICY_URL } from '@/constants/api';

it('opens the privacy policy without an account', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<PrivacyPolicyLink />);
  await fireEvent.press(screen.getByRole('link'));
  expect(openURL).toHaveBeenCalledWith(PRIVACY_POLICY_URL);
});
