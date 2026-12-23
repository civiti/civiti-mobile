import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Alert } from 'react-native';

import { AuthorityPicker } from '@/components/authority-picker';
import { Localization } from '@/constants/localization';
import { MAX_AUTHORITIES } from '@/constants/validation';
import { getAuthorities, getSuggestedAuthorities } from '@/services/authorities';
import { NetworkError } from '@/services/errors';
import type { DraftAuthority } from '@/store/issue-draft';

jest.mock('@/services/authorities', () => ({
  getAuthorities: jest.fn(),
  getSuggestedAuthorities: jest.fn(),
}));

const text = Localization.newIssue;
const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

const listed = (name: string) => ({
  id: `id-${name}`,
  name,
  email: `${name.toLowerCase()}@x.ro`,
  city: 'București',
  district: 'Sector 4',
});
const chosen = (name: string): DraftAuthority => ({
  authorityId: `id-${name}`,
  name,
  email: `${name.toLowerCase()}@x.ro`,
});
const typed = { authorityId: null, name: 'Administratorul', email: 'admin@bloc.ro' };

const onChange = jest.fn();
let client: QueryClient;

function Picker({ initial }: { initial: DraftAuthority[] }) {
  const [value, setValue] = useState(initial);
  return (
    <AuthorityPicker
      district="Sector 4"
      problemType="pothole"
      category="Infrastructure"
      value={value}
      onChange={(next) => {
        onChange(next);
        setValue(next);
      }}
    />
  );
}
const open = (initial: DraftAuthority[] = []) =>
  render(
    <QueryClientProvider client={client}>
      <Picker initial={initial} />
    </QueryClientProvider>,
  );
const getNames = () =>
  screen.getAllByRole('checkbox').map((card) => card.props.accessibilityLabel as string);
const tap = (name: string) => fireEvent.press(screen.getByRole('checkbox', { name }));
async function add(name: string, email: string) {
  await fireEvent.press(screen.getByRole('button', { name: text.addAuthority }));
  await fireEvent.changeText(screen.getByLabelText(text.authorityName), name);
  await fireEvent.changeText(screen.getByLabelText(text.authorityEmail), email);
  await fireEvent.press(screen.getByRole('button', { name: text.add }));
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getSuggestedAuthorities).mockResolvedValue([
    { ...listed('Primaria'), preselected: true },
    { ...listed('Strazi'), preselected: false },
  ]);
  jest
    .mocked(getAuthorities)
    .mockResolvedValue(['Metrou', 'Politia', 'Primaria', 'Strazi'].map(listed));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => client.clear());

it('lists the suggested ones first, each one once', async () => {
  await open();
  await screen.findByText('Metrou');
  expect(getNames()).toEqual(['Primaria', 'Strazi', 'Metrou', 'Politia']);
  expect(getAuthorities).toHaveBeenCalledWith({ city: 'București', district: 'Sector 4' });
});

it('chooses and gives up an authority', async () => {
  await open([chosen('Primaria')]);
  await screen.findByText('Metrou');
  await tap('Metrou');
  expect(onChange).toHaveBeenLastCalledWith([chosen('Primaria'), chosen('Metrou')]);
  await tap('Primaria');
  expect(onChange).toHaveBeenLastCalledWith([chosen('Metrou')]);
});

it('takes one the server does not know, and lets it go again', async () => {
  await open([chosen('Primaria')]);
  await screen.findByText('Metrou');
  await add(' Administratorul ', ' admin@bloc.ro ');
  expect(onChange).toHaveBeenLastCalledWith([chosen('Primaria'), typed]);
  expect(screen.queryByLabelText(text.authorityName)).toBeNull();

  await tap('Administratorul');
  expect(onChange).toHaveBeenLastCalledWith([chosen('Primaria')]);
});

it('says what is wrong with a typed authority', async () => {
  await open([chosen('Primaria')]);
  await screen.findByText('Metrou');
  await add('', 'admin');
  expect(screen.getByText(text.authorityNameRequired)).toBeOnTheScreen();
  expect(screen.getByText(text.authorityEmailInvalid)).toBeOnTheScreen();

  await fireEvent.changeText(screen.getByLabelText(text.authorityEmail), 'PRIMARIA@x.ro');
  expect(screen.getByText(text.authorityAlreadyChosen)).toBeOnTheScreen();
  expect(onChange).not.toHaveBeenCalled();
});

it('never holds two authorities with one email', async () => {
  await open();
  await screen.findByText('Metrou');
  // The email of a known one stands for that one.
  await add('Poliția mea', 'politia@x.ro');
  expect(onChange).toHaveBeenLastCalledWith([chosen('Politia')]);
});

it('replaces a typed one by the known one with its email', async () => {
  await open([{ ...typed, email: 'metrou@x.ro' }]);
  await screen.findByText('Metrou');
  await tap('Metrou');
  expect(onChange).toHaveBeenLastCalledWith([chosen('Metrou')]);
});

it('stops at the limit', async () => {
  const full = Array.from({ length: MAX_AUTHORITIES }, (_, i) => ({
    ...typed,
    name: `Nr ${i}`,
    email: `${i}@x.ro`,
  }));
  await open(full);
  await screen.findByText('Metrou');
  await tap('Metrou');
  expect(alert).toHaveBeenCalledWith(text.maxAuthorities(MAX_AUTHORITIES));
  expect(onChange).not.toHaveBeenCalled();

  await add('Alta', 'alta@x.ro');
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByLabelText(text.authorityName).props.value).toBe('Alta');
});

it('can load the list again after a failure', async () => {
  jest.mocked(getAuthorities).mockRejectedValueOnce(new NetworkError());
  await open([typed]);
  await screen.findByText(text.authoritiesFailed);
  expect(getNames()).toContain('Administratorul');
  await fireEvent.press(screen.getByRole('button', { name: Localization.actions.retry }));
  expect(await screen.findByText('Metrou')).toBeOnTheScreen();
  expect(screen.queryByText(text.authoritiesFailed)).toBeNull();
});
