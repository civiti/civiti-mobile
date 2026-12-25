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

describe('another wording', () => {
  const reword: DraftAction = {
    type: 'textReplaced',
    from: {
      description: 'Mai multe mașini ocupă trotuarul.',
      desiredOutcome: 'Eliberarea trotuarului.',
    },
    to: { description: 'Trotuarul este ocupat de mașini.', desiredOutcome: 'Trotuar liber.' },
  };

  it('leaves alone what the user typed in the meantime', () => {
    const { fields } = run([
      autofilled,
      { type: 'fieldEdited', change: { description: 'Scriu încă' } },
      reword,
    ]);
    expect(fields).toMatchObject({ description: 'Scriu încă', desiredOutcome: 'Trotuar liber.' });
  });

  it('does not change who wrote the text, nor what has to be checked', () => {
    const before = run([
      autofilled,
      { type: 'fieldEdited', change: { desiredOutcome: 'Eliberarea trotuarului.' } },
    ]);
    const after = run([reword], before);
    expect(after.fields.description).toBe('Trotuarul este ocupat de mașini.');
    expect(after).toEqual({
      ...before,
      fields: after.fields,
      textsBefore: {
        description: 'Mai multe mașini ocupă trotuarul.',
        desiredOutcome: 'Eliberarea trotuarului.',
      },
    });
    expect(after.autofill?.unsureFields).toEqual(['urgency', 'description']);
  });

  it('can be taken back, also after a second one, for the texts that were replaced', () => {
    const before = run([
      autofilled,
      { type: 'fieldEdited', change: { desiredOutcome: 'Scriu încă' } },
    ]);
    const second: DraftAction = {
      type: 'textReplaced',
      from: { description: 'Trotuarul este ocupat de mașini.', communityImpact: 'Neschimbat' },
      to: { description: 'Nu se poate trece pe trotuar.', communityImpact: 'Neschimbat' },
    };
    const after = run([reword, second], before);
    expect(after.fields.description).toBe('Nu se poate trece pe trotuar.');
    expect(after.textsBefore).toEqual({ description: 'Mai multe mașini ocupă trotuarul.' });
    expect(run([{ type: 'textRestored' }], after)).toEqual(before);
  });

  it('keeps the way back to a text of the user when only the texts of the AI change', () => {
    const own: DraftAction[] = [
      { type: 'photoAdded', photo: photo('a') },
      autofilled,
      { type: 'fieldEdited', change: { description: 'Mai multe mașini ocupă trotuarul.' } },
      reword,
    ];
    const before = { description: 'Mai multe mașini ocupă trotuarul.' };
    expect(run(own).textsBefore).toHaveProperty('desiredOutcome');
    expect(run([...own, { type: 'photoRemoved', id: 'a' }]).textsBefore).toEqual(before);
    const readAgain = run([...own, autofilled]);
    expect(readAgain.textsBefore).toEqual(before);
    expect(run([{ type: 'textRestored' }], readAgain).fields.description).toBe(before.description);
  });

  it.each<[string, DraftAction, boolean]>([
    ['the user edits a text', { type: 'fieldEdited', change: { communityImpact: 'Pietonii' } }, false],
    ['the photos are read again', autofilled, false],
    ['the photo of the text is gone', { type: 'photoRemoved', id: 'a' }, false],
    ['the user edits the title', { type: 'fieldEdited', change: { title: 'Trotuar' } }, true],
  ])('when %s: can still be taken back?', (_, action, canUndo) => {
    const draft = run([{ type: 'photoAdded', photo: photo('a') }, autofilled, reword, action]);
    expect(draft.textsBefore != null).toBe(canUndo);
  });

  it('of a text of the AI goes with the photo, that of a text of the user stays', () => {
    const draft = run([
      { type: 'photoAdded', photo: photo('a') },
      autofilled,
      { type: 'fieldEdited', change: { desiredOutcome: 'Eliberarea trotuarului.' } },
      reword,
      { type: 'photoRemoved', id: 'a' },
    ]);
    expect(draft.fields).toEqual({ ...EMPTY_DRAFT.fields, desiredOutcome: 'Trotuar liber.' });
  });
});

describe('photos that show no public problem', () => {
  const nothing: AutofillResponse = {
    ...response,
    isCivicIssue: false,
    problemType: 'other',
    category: 'Other',
    urgency: 'Low',
    title: null,
    description: null,
    desiredOutcome: null,
    communityImpact: null,
  };

  it('leave the category to the user and the urgency as it was', () => {
    const draft = run([{ type: 'autofilled', photoIds: ['a'], response: nothing }]);
    expect(draft.fields).toEqual(EMPTY_DRAFT.fields);
    expect(draft.autofill).toMatchObject({
      status: 'done',
      isCivicIssue: false,
      problemType: null,
      category: null,
      filledFields: [],
      unsureFields: [],
    });
  });
});

describe('what the AI filled in', () => {
  it('does not count what the user had written', () => {
    const { autofill } = run([{ type: 'fieldEdited', change: { title: 'Titlul meu' } }, autofilled]);
    expect(autofill?.filledFields).toEqual(['category', 'urgency', 'description', 'desiredOutcome']);
  });

  it('counts as nothing without a title and a description, so it can be tried again', () => {
    const vague = { ...response, title: null, description: null };
    const read: DraftAction = { type: 'autofilled', photoIds: ['a'], response: vague };
    expect(run([read]).autofill).toMatchObject({ status: 'failed', licensePlatesVisible: true });
    // Someone who reads that nothing was written does not look into the closed part.
    expect(run([read]).fields).toEqual({ ...EMPTY_DRAFT.fields, category: 'Transportation' });
    expect(run([read]).autofill?.filledFields).toEqual(['category']);

    const written = run([{ type: 'fieldEdited', change: { title: 'Titlul meu' } }, read]);
    expect(written.autofill?.status).toBe('done');
  });

  it('remembers which photos show people or number plates, also after a later run', () => {
    const privacy = { facesVisible: true, licensePlatesVisible: false, photoIndexes: [1, 7] };
    const draft = run([
      { type: 'autofilled', photoIds: ['a', 'b'], response: { ...response, privacy } },
      { type: 'autofillFailed', photoIds: ['c', 'a', 'b'], warning: 'Scrie tu.' },
    ]);
    // There was no eighth photo.
    expect(draft.autofill?.privatePhotoIds).toEqual(['b']);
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

  it('of another category are not kept, so a report can not go out with them', () => {
    const suggested = run([
      autofilled,
      { type: 'placeSet', place },
      { type: 'authoritiesSuggested', authorities: [cityHall] },
    ]);
    const chosen = run([{ type: 'fieldEdited', change: { category: 'Safety' } }], suggested);
    expect(chosen.authorities).toEqual([]);
    const readAgain = run([{ ...autofilled, photoIds: ['a', 'b'] }], suggested);
    expect(readAgain.authorities).toEqual([]);

    const retitled = run([{ type: 'fieldEdited', change: { title: 'Alt titlu' } }], suggested);
    expect(retitled.authorities).toEqual([cityHall]);
  });

  it('that the user chose stay with another category', () => {
    const draft = run([
      { type: 'authoritiesEdited', authorities: [police] },
      { type: 'fieldEdited', change: { category: 'Safety' } },
      autofilled,
    ]);
    expect(draft.authorities).toEqual([police]);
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

  it('go with the last photo, like the place and the text of the AI, but not the text of the user', () => {
    const chosen = run([
      { type: 'photoAdded', photo: photo('a') },
      { type: 'photoAdded', photo: photo('b') },
      { ...autofilled, photoIds: ['a', 'b'] },
      { type: 'fieldEdited', change: { title: 'Titlul meu' } },
      { type: 'placeSet', place },
      { type: 'authoritiesEdited', authorities: [cityHall] },
    ]);
    const one = run([{ type: 'photoRemoved', id: 'a' }], chosen);
    expect(one).toMatchObject({ place, authorities: [cityHall] });
    expect(one.fields.description).toBe('Mai multe mașini ocupă trotuarul.');

    const none = run([{ type: 'photoRemoved', id: 'b' }], one);
    expect(none).toMatchObject({ place: null, authorities: [], hasEditedAuthorities: false });
    expect(none.fields).toEqual({ ...EMPTY_DRAFT.fields, title: 'Titlul meu' });
    expect(none.autofill).toBeNull();
  });
});

describe('when none of the photos the AI wrote about is left', () => {
  const written = run([
    { type: 'photoAdded', photo: photo('a') },
    autofilled,
    { type: 'fieldEdited', change: { title: 'Titlul meu' } },
    { type: 'photoAdded', photo: photo('b') },
  ]);
  const deleteOld: DraftAction = { type: 'photoRemoved', id: 'a' };

  it('its text goes, but not the text of the user', () => {
    const draft = run([deleteOld], written);
    expect(draft.fields).toEqual({ ...EMPTY_DRAFT.fields, title: 'Titlul meu' });
    expect(draft.autofill).toBeNull();
  });

  it.each([
    { type: 'autofillFailed', photoIds: ['a', 'b'], warning: 'Scrie tu.' },
    { type: 'autofillStopped', photoIds: ['a', 'b'] },
  ] satisfies DraftAction[])('its text goes also after a later run did not end: $type', (ended) => {
    const draft = run([ended, deleteOld], written);
    expect(draft.fields.description).toBe('');
    expect(draft.autofill).toBeNull();
  });
});

it('remembers that the user stopped the AI, whichever photo is deleted', () => {
  const draft = run([
    { type: 'photoAdded', photo: photo('a') },
    { type: 'photoAdded', photo: photo('b') },
    { type: 'autofillStopped', photoIds: ['a'] },
    { type: 'photoRemoved', id: 'b' },
  ]);
  expect(draft.autofill).toMatchObject({ status: 'stopped', photoIds: ['a'] });
});

describe('the place of a photo that is deleted', () => {
  const at = (latitude: number): DraftPosition => ({ latitude, longitude: 26.1, accuracy: 5 });
  const place = { latitude: 44.43, longitude: 26.1, address: 'Strada A 1', district: 'Sector 1' };
  const cityHall = { authorityId: '1', name: 'Primăria Sector 1', email: 'a@ps1.ro' };
  const afterDeleting = (old: DraftPosition | null, ...others: (DraftPosition | null)[]) =>
    run([
      { type: 'photoAdded', photo: photo('old', old) },
      { type: 'placeSet', place },
      { type: 'authoritiesEdited', authorities: [cityHall] },
      ...others.map((position, i): DraftAction => ({
        type: 'photoAdded',
        photo: photo(`new-${i}`, position),
      })),
      { type: 'photoRemoved', id: 'old' },
    ]);

  it('goes too when the photos that stay were taken elsewhere', () => {
    expect(afterDeleting(at(44.4301), at(44.41))).toMatchObject({
      place: null,
      authorities: [],
      hasEditedAuthorities: false,
    });
  });

  it('goes too while it is not known yet where the others were taken', () => {
    expect(afterDeleting(at(44.43), null).place).toBeNull();
    expect(afterDeleting(at(44.43), at(44.41), null).place).toBeNull();
  });

  it('stays while a remaining photo belongs to it', () => {
    expect(afterDeleting(at(44.43), at(44.41), at(44.4305)).place).toEqual(place);
    expect(afterDeleting(at(44.43), null, at(44.4305)).place).toEqual(place);
  });

  it('stays when it was chosen far from all photos', () => {
    expect(afterDeleting(at(44.41), at(44.4101)).place).toEqual(place);
    expect(afterDeleting(null, at(44.41)).place).toEqual(place);
  });
});

it('gives up a sent photo again when the server refused the report', () => {
  const added = run([{ type: 'photoAdded', photo: photo('a') }]);
  const sent = run([{ type: 'photosSent' }], added);
  expect(sent.photos[0].isSent).toBe(true);
  expect(run([{ type: 'photosRefused' }], sent).photos[0].isSent).toBe(false);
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

  it.each([null, '', '{', 'null', '{"version":1,"draft":{"photos":[]}}', '{"version":1}'])(
    'is ignored when it cannot be used: %s',
    (raw) => expect(parseDraft(raw)).toBeNull(),
  );
});
