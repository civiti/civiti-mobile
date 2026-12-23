import type { IssueCategory } from '@/constants/enums';
import type { AutofillResponse } from '@/types/autofill';

import {
  draftReducer,
  EMPTY_DRAFT,
  getProblemType,
  getStartPosition,
  parseDraft,
  serializeDraft,
  type DraftAction,
  type DraftPhoto,
  type DraftPosition,
  type IssueDraft,
} from '../issue-draft';

const run = (actions: DraftAction[], start: IssueDraft = EMPTY_DRAFT) =>
  actions.reduce(draftReducer, start);

const photo = (id: string, position: DraftPosition | null = null): DraftPhoto => ({
  id,
  fileName: `${id}.jpg`,
  position,
  uploadedUrl: null,
});

const response: AutofillResponse = {
  isCivicIssue: true,
  problemType: 'illegalParking',
  category: 'Transportation',
  urgency: 'High',
  title: 'Mașini parcate pe trotuar',
  description: 'Mai multe mașini ocupă trotuarul.',
  desiredOutcome: 'Eliberarea trotuarului.',
  communityImpact: null,
  confidence: {
    problemType: 'high',
    category: 'high',
    urgency: 'low',
    title: 'high',
    description: 'low',
    desiredOutcome: 'medium',
    communityImpact: 'low',
  },
  privacy: { facesVisible: false, licensePlatesVisible: true, photoIndexes: [0] },
  usedFallback: false,
  warning: null,
};
const autofilled: DraftAction = { type: 'autofilled', photoIds: ['a'], response };

describe('autofill', () => {
  it('fills in the empty form and marks what it is not sure about', () => {
    const { fields, autofill } = run([autofilled]);

    expect(fields).toEqual({
      category: 'Transportation',
      urgency: 'High',
      title: 'Mașini parcate pe trotuar',
      description: 'Mai multe mașini ocupă trotuarul.',
      desiredOutcome: 'Eliberarea trotuarului.',
      communityImpact: '',
    });
    // communityImpact has low confidence too, but there is nothing to check.
    expect(autofill?.unsureFields).toEqual(['urgency', 'description']);
  });

  it('never replaces what the user typed, not even with an emptied field', () => {
    const { fields } = run([
      { type: 'fieldEdited', change: { title: 'Titlul meu', desiredOutcome: '' } },
      autofilled,
    ]);

    expect(fields.title).toBe('Titlul meu');
    expect(fields.desiredOutcome).toBe('');
    expect(fields.category).toBe('Transportation');
  });

  it('replaces its own earlier text when it runs for other photos', () => {
    const second = { ...response, title: 'Trotuar blocat', description: null };
    const { fields } = run([
      autofilled,
      { type: 'autofilled', photoIds: ['a', 'b'], response: second },
    ]);

    expect(fields.title).toBe('Trotuar blocat');
    expect(fields.description).toBe('');
  });

  it('keeps the form when the server could not read the photos', () => {
    const fallback = { ...response, title: null, usedFallback: true, warning: 'Scrie tu.' };
    const { fields, autofill } = run([
      { type: 'fieldEdited', change: { description: 'Text scris de mine' } },
      { type: 'autofilled', photoIds: ['a'], response: fallback },
    ]);

    expect(fields).toEqual({ ...EMPTY_DRAFT.fields, description: 'Text scris de mine' });
    expect(autofill).toMatchObject({ status: 'failed', warning: 'Scrie tu.', problemType: null });
  });

  it('still knows what it saw when a later run does not end', () => {
    const { fields, autofill } = run([autofilled, { type: 'autofillStopped', photoIds: ['a', 'b'] }]);

    expect(fields.title).toBe('Mașini parcate pe trotuar');
    expect(autofill).toMatchObject({
      status: 'stopped',
      photoIds: ['a', 'b'],
      licensePlatesVisible: true,
      problemType: 'illegalParking',
    });
  });

  it('tells the kind of problem only for the category it belongs to', () => {
    const choose = (category: IssueCategory): DraftAction => ({
      type: 'fieldEdited',
      change: { category },
    });
    expect(getProblemType(EMPTY_DRAFT)).toBeNull();
    expect(getProblemType(run([autofilled]))).toBe('illegalParking');
    expect(getProblemType(run([autofilled, choose('Safety')]))).toBeNull();
    expect(getProblemType(run([autofilled, choose('Safety'), choose('Transportation')]))).toBe(
      'illegalParking',
    );
  });

  it('stops asking to check a field once the user changed it', () => {
    const { autofill } = run([
      autofilled,
      { type: 'fieldEdited', change: { description: 'Corectat' } },
    ]);
    expect(autofill?.unsureFields).toEqual(['urgency']);
    // Nor when the AI is unsure about it again, with other photos.
    const again = run([
      autofilled,
      { type: 'fieldEdited', change: { description: 'Am scris eu.' } },
      { ...autofilled, photoIds: ['a', 'b'] },
    ]);
    expect(again.autofill?.unsureFields).toEqual(['urgency']);
  });
});

describe('authorities', () => {
  const place = { latitude: 44.4, longitude: 26.1, address: 'Strada A 1', district: 'Sector 4' };
  const cityHall = { authorityId: '1', name: 'Primăria Sector 4', email: 'a@ps4.ro' };
  const police = { authorityId: '2', name: 'Poliția Locală', email: 'b@ps4.ro' };

  it('follow the suggestions until the user changes them', () => {
    const suggested = run([
      { type: 'placeSet', place },
      { type: 'authoritiesSuggested', authorities: [cityHall] },
      { type: 'authoritiesSuggested', authorities: [police] },
    ]);
    expect(suggested.authorities).toEqual([police]);

    const edited = run(
      [
        { type: 'authoritiesEdited', authorities: [] },
        { type: 'authoritiesSuggested', authorities: [police] },
      ],
      suggested,
    );
    expect(edited.authorities).toEqual([]);
  });

  it('stay when the pin moves within the sector and go when it leaves it', () => {
    const chosen = run([
      { type: 'placeSet', place },
      { type: 'authoritiesEdited', authorities: [cityHall] },
    ]);

    const nudged = run([{ type: 'placeSet', place: { ...place, latitude: 44.401 } }], chosen);
    expect(nudged).toMatchObject({ authorities: [cityHall], hasEditedAuthorities: true });

    const moved = run([{ type: 'placeSet', place: { ...place, district: 'Sector 5' } }], chosen);
    expect(moved).toMatchObject({ authorities: [], hasEditedAuthorities: false });
  });

  it('go with the place when the last photo does, but the text stays', () => {
    const chosen = run([
      { type: 'photoAdded', photo: photo('a') },
      { type: 'photoAdded', photo: photo('b') },
      { type: 'fieldEdited', change: { title: 'Titlul meu' } },
      { type: 'placeSet', place },
      { type: 'authoritiesEdited', authorities: [cityHall] },
    ]);
    const one = run([{ type: 'photoRemoved', id: 'a' }], chosen);
    expect(one).toMatchObject({ place, authorities: [cityHall] });

    const none = run([{ type: 'photoRemoved', id: 'b' }], one);
    expect(none).toMatchObject({ place: null, authorities: [], hasEditedAuthorities: false });
    expect(none.fields.title).toBe('Titlul meu');
  });
});

it('takes a place that was confirmed again, on a map that only settled, as no change', () => {
  const place = { latitude: 44.4, longitude: 26.1, address: 'Strada A 1', district: 'Sector 4' };
  const draft = run([{ type: 'placeSet', place }]);
  expect(run([{ type: 'placeSet', place: { ...place, latitude: 44.400001 } }], draft)).toBe(draft);
  expect(run([{ type: 'placeSet', place: { ...place, address: 'Strada B 2' } }], draft)).not.toBe(draft);
});

describe('getStartPosition', () => {
  const at = (latitude: number, accuracy: number | null): DraftPosition => ({
    latitude,
    longitude: 26.1,
    accuracy,
  });

  it('uses the first photo that knows where it was taken', () => {
    const start = getStartPosition([photo('a'), photo('b', at(44.4, 12)), photo('c', at(44.4005, 5))]);
    expect(start).toEqual({ latitude: 44.4, longitude: 26.1, accuracy: 12, isPrecise: true });
  });

  it('does not trust a rough position', () => {
    expect(getStartPosition([photo('a', at(44.4, 1500))])?.isPrecise).toBe(false);
  });

  it('gives up when the photos were taken in different places', () => {
    expect(getStartPosition([photo('a', at(44.4, 5)), photo('b', at(44.41, 5))])).toBeNull();
    expect(getStartPosition([photo('a')])).toBeNull();
  });
});

describe('the saved draft', () => {
  it('survives a round trip', () => {
    const draft = run([{ type: 'photoAdded', photo: photo('a') }, autofilled]);
    expect(parseDraft(serializeDraft(draft))).toEqual(draft);
  });

  it.each([null, '', '{', 'null', '{"version":0,"draft":{"photos":[]}}', '{"version":1}'])(
    'is ignored when it cannot be used: %s',
    (raw) => expect(parseDraft(raw)).toBeNull(),
  );
});
