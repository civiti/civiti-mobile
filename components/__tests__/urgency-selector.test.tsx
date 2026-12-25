import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { UrgencySelector } from '@/components/urgency-selector';
import { Localization } from '@/constants/localization';
import { Colors } from '@/constants/theme';

it('gives each word the room it needs, on a second row if necessary', async () => {
  await render(<UrgencySelector value="Medium" onValueChange={jest.fn()} />);
  const chosen = screen.getByRole('radio', { name: Localization.urgency.Medium });
  expect(StyleSheet.flatten(chosen.parent?.props.style).flexWrap).toBe('wrap');
  // `flex` would make all of them equally wide, whatever the words are.
  expect(StyleSheet.flatten(chosen.props.style)).toMatchObject({ flexGrow: 1, minHeight: 44 });
  expect(StyleSheet.flatten(chosen.props.style).flex).toBeUndefined();
});

it('writes the chosen word in the colour of the text, on the colour of the urgency', async () => {
  await render(<UrgencySelector value="Medium" onValueChange={jest.fn()} />);
  expect(screen.getByRole('radio', { name: Localization.urgency.Medium })).toHaveStyle({
    backgroundColor: Colors.light.warningMuted,
  });
  expect(screen.getByText(Localization.urgency.Medium)).toHaveStyle({ color: Colors.light.text });
});
