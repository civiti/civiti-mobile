import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { LegalLink } from '@/components/legal-link';

it('opens the page without an account', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<LegalLink title="Termeni" url="https://civiti.ro/terms" />);
  await fireEvent.press(screen.getByRole('link', { name: 'Termeni' }));
  expect(openURL).toHaveBeenCalledWith('https://civiti.ro/terms');
});
