import type { AutofillResponse } from '@/types/autofill';

import {
  draftReducer,
  EMPTY_DRAFT,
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
    expect(autofill).toMatchObject({ hasFailed: true, warning: 'Scrie tu.', problemType: null });
  });

  it('stops asking to check a field once the user changed it', () => {
    const { autofill } = run([
      autofilled,
      { type: 'fieldEdited', change: { description: 'Corectat' } },
    ]);
    expect(autofill?.unsureFields).toEqual(['urgency']);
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
