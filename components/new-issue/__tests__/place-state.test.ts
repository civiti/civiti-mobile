import type { PlaceAtPoint, PlaceSuggestion } from '@/types/places';

import {
  CITY_CENTER,
  describePlace,
  getLookupPoint,
  getStartState,
  placeReducer,
  type PlaceAction,
  type PlaceState,
} from '../place-state';

const HOME = { latitude: 44.43, longitude: 26.1 };
const FAR = { latitude: 44.44, longitude: 26.12 };
/** About 4 and 15 metres north of a point. */
const nudge = (point: typeof HOME) => ({ ...point, latitude: point.latitude + 0.00004 });
const step = (point: typeof HOME) => ({ ...point, latitude: point.latitude + 0.000135 });

const saved = { ...HOME, address: 'Strada Veche 1, București', district: 'Sector 2' };
const suggestion: PlaceSuggestion = {
  label: 'Strada Reșița 14',
  secondaryText: 'Sector 4',
  kind: 'address',
  address: 'Strada Reșița 14, București',
  latitude: 44.38429,
  longitude: 26.10154,
  district: 'Sector 4',
  isExact: true,
};
const pick: PlaceAction = { type: 'picked', suggestion, attribution: '© OSM' };
const pickedPoint = { latitude: suggestion.latitude, longitude: suggestion.longitude };
const answer: PlaceAtPoint = {
  inServiceArea: true,
  district: 'Sector 1',
  address: 'Bulevardul Dacia 71, București',
  street: 'Bulevardul Dacia',
  houseNumber: '71',
  distanceMeters: 7,
  nearDistrictBorder: false,
  nearbyDistricts: [],
  attribution: '© OSM',
};
const onBorder = { ...answer, nearDistrictBorder: true, nearbyDistricts: ['Sector 2'] };

const start = (options: Partial<Parameters<typeof getStartState>[0]> = {}) =>
  getStartState({ initialPlace: null, startPosition: { ...HOME, isPrecise: true }, ...options });
const run = (state: PlaceState, ...actions: PlaceAction[]) => actions.reduce(placeReducer, state);
const moveTo = (to: typeof HOME, addressBefore?: string | null): PlaceAction => ({
  type: 'moved',
  to,
  addressBefore,
});

describe('a picked suggestion', () => {
  it('needs no lookup, also after the map stops there', () => {
    const state = run(start(), pick, moveTo(nudge(pickedPoint)));
    expect(getLookupPoint(state)).toBeNull();
    expect(describePlace(state, undefined).place).toMatchObject({
      address: suggestion.address,
      district: 'Sector 4',
    });
  });

  it('survives a late event of the move before it', () => {
    const state = run(start(), { type: 'left' }, pick, { type: 'left' }, moveTo(FAR), moveTo(pickedPoint));
    expect(getLookupPoint(state)).toBeNull();
    expect(describePlace(state, undefined).place).toEqual({
      ...pickedPoint,
      address: suggestion.address,
      district: 'Sector 4',
    });
  });

  it('keeps its text but not its sector once the pin is elsewhere', () => {
    const state = run(start(), pick, moveTo(FAR));
    expect(getLookupPoint(state)).toEqual(FAR);
    expect(describePlace(state, undefined)).toMatchObject({ place: null, district: null });
    expect(describePlace(state, answer)).toMatchObject({
      place: { ...FAR, address: suggestion.address, district: 'Sector 1' },
      addressAtPin: answer.address,
    });
    expect(describePlace(run(state, { type: 'pinAddressUsed' }), answer)).toMatchObject({
      place: { address: answer.address },
      addressAtPin: null,
    });
  });
});

it('keeps a picked address that the server also finds at the pin', () => {
  const away = run(start(), pick, moveTo(FAR, suggestion.address));
  expect(describePlace(away, answer).address).toBe(suggestion.address);
  const same = { ...answer, address: suggestion.address };
  expect(describePlace(away, same).addressAtPin).toBeNull();
});

describe('moving the map', () => {
  it('follows small moves without a new lookup', () => {
    const state = run(start(), moveTo(nudge(HOME)));
    expect(getLookupPoint(state)).toEqual(HOME);
    expect(describePlace(state, answer).place).toMatchObject(nudge(HOME));
  });

  it('looks up every place further than ten metres, also when it is reached in small steps', () => {
    expect(getLookupPoint(run(start(), moveTo(step(HOME))))).toEqual(step(HOME));
    const steps = [nudge(HOME), nudge(nudge(HOME)), nudge(nudge(nudge(HOME)))];
    expect(getLookupPoint(run(start(), ...steps.map((to) => moveTo(to))))).toEqual(steps[2]);
  });

  it('knows nothing about the pin while the map slides', () => {
    expect(describePlace(run(start(), { type: 'left' }), onBorder)).toMatchObject({
      address: null,
      districtOptions: [],
    });
    const sliding = run(start({ initialPlace: saved }), { type: 'left' });
    expect(describePlace(sliding, answer)).toMatchObject({ place: null, district: null });
    expect(describePlace(run(sliding, moveTo(HOME)), undefined).place).toEqual(saved);
  });

  it('counts the city centre only after the map was moved', () => {
    const opened = run(start({ startPosition: null }), { type: 'left' }, moveTo(CITY_CENTER));
    expect(getLookupPoint(opened)).toBeNull();
    expect(describePlace(opened, undefined)).toMatchObject({ place: null, needsMove: true });
    expect(describePlace(run(opened, moveTo(FAR)), answer).place).toMatchObject(FAR);
    expect(getLookupPoint(run(opened, moveTo(FAR), moveTo(CITY_CENTER)))).toEqual(CITY_CENTER);
  });
});

describe('the sector', () => {
  it('stays as chosen at a border until the pin moves', () => {
    const chosen = run(start(), { type: 'districtChosen', district: 'Sector 2', isGuess: false });
    expect(describePlace(chosen, onBorder)).toMatchObject({
      district: 'Sector 2',
      districtOptions: ['Sector 1', 'Sector 2'],
    });
    expect(describePlace(run(chosen, moveTo(nudge(HOME))), onBorder).district).toBe('Sector 2');
    expect(describePlace(run(chosen, moveTo(step(HOME))), onBorder).district).toBe('Sector 1');
  });

  it('of a saved place is corrected when the pin cannot be in it', () => {
    const state = start({ initialPlace: saved });
    expect(describePlace(state, undefined).place).toEqual(saved);
    expect(describePlace(state, onBorder).district).toBe('Sector 2');
    expect(describePlace(state, answer).district).toBe('Sector 1');
  });

  describe('without an answer of the server', () => {
    const typed: PlaceAction = { type: 'typed', address: 'Aleea Nouă 3' };
    const guess: PlaceAction = { type: 'districtChosen', district: 'Sector 5', isGuess: true };
    const describeFailed = (state: PlaceState) => describePlace(state, undefined, true);

    it('can be any of the six, and completes a typed address', () => {
      expect(describeFailed(start())).toMatchObject({ isUnverified: true, place: null });
      expect(describeFailed(start()).districtOptions).toHaveLength(6);
      // The sector alone is not a place.
      expect(describeFailed(run(start(), guess)).place).toBeNull();
      expect(describeFailed(run(start(), typed)).place).toBeNull();

      const complete = describeFailed(run(start(), typed, guess));
      expect(complete.place).toEqual({ ...HOME, address: 'Aleea Nouă 3', district: 'Sector 5' });
      // The user may have tapped the wrong one.
      expect(complete.districtOptions).toHaveLength(6);
    });

    it('goes when the pin moves', () => {
      const moved = describeFailed(run(start(), typed, guess, moveTo(FAR)));
      expect(moved).toMatchObject({ place: null, district: null, isUnverified: true });
    });

    it('goes when the answer comes, also one that would allow it at a border', () => {
      const near = { ...onBorder, nearbyDistricts: ['Sector 5'] };
      expect(describePlace(run(start(), typed, guess), near).district).toBe('Sector 1');
    });

    it('is not asked for when the place is complete, nor while the map slides', () => {
      const none = { isUnverified: false, districtOptions: [] };
      expect(describeFailed(start({ initialPlace: saved }))).toMatchObject(none);
      expect(describeFailed(run(start(), { type: 'left' }))).toMatchObject(none);
    });
  });

  it('is missing outside the city, whatever the address', () => {
    const outside = { ...answer, inServiceArea: false, district: null, address: null };
    const state = run(start({ initialPlace: saved }), moveTo(FAR));
    expect(describePlace(state, outside)).toMatchObject({ place: null, isOutside: true });
  });
});

describe('a saved address', () => {
  it('follows the pin when it came from the pin', () => {
    const state = run(start({ initialPlace: saved }), moveTo(FAR, saved.address));
    expect(describePlace(state, answer).address).toBe(answer.address);
  });

  it('follows the pin when it is not known yet whether it came from there', () => {
    const state = run(start({ initialPlace: saved }), moveTo(FAR));
    expect(describePlace(state, answer)).toMatchObject({
      address: answer.address,
      addressAtPin: null,
    });
  });

  it('stays when the server knows no address there, or could not say', () => {
    const state = run(start({ initialPlace: saved }), moveTo(FAR, null));
    expect(describePlace(state, answer).address).toBe(saved.address);
  });

  it('stays when it was written by hand', () => {
    const state = run(start({ initialPlace: saved }), moveTo(FAR, 'Strada Nouă 2, București'));
    expect(describePlace(state, answer)).toMatchObject({
      address: saved.address,
      addressAtPin: answer.address,
    });
  });
});

it('never drops an address typed after the picker opened, however late the server answers', () => {
  const typed: PlaceAction = { type: 'typed', address: 'Aleea Nouă 3' };
  const state = run(start({ initialPlace: saved }), typed, moveTo(FAR));
  expect(describePlace(state, answer).address).toBe('Aleea Nouă 3');
});

it('keeps a typed address with the sector of the pin, and offers another one only after a move', () => {
  const state = run(start(), { type: 'typed', address: 'Aleea Nouă 3' });
  expect(describePlace(state, answer)).toMatchObject({
    place: { ...HOME, address: 'Aleea Nouă 3', district: 'Sector 1' },
    addressAtPin: null,
  });
  expect(describePlace(run(state, moveTo(FAR)), answer).addressAtPin).toBe(answer.address);
});

describe('the hint to move the map', () => {
  const needsMove = (state: PlaceState, found = answer) => describePlace(state, found).needsMove;

  it('shows when the start is only approximate or has no house number, until the map is moved', () => {
    const roughly = start({ startPosition: { ...HOME, isPrecise: false } });
    expect(needsMove(start())).toBe(false);
    expect(needsMove(roughly)).toBe(true);
    expect(needsMove(start(), { ...answer, houseNumber: null })).toBe(true);
    expect(needsMove(run(roughly, moveTo(FAR)))).toBe(false);
  });

  it('shows for a suggestion that is not exact', () => {
    expect(needsMove(run(start(), pick))).toBe(false);
    const street: PlaceAction = { ...pick, suggestion: { ...suggestion, isExact: false } };
    expect(needsMove(run(start(), street))).toBe(true);
  });
});

describe('the location of the phone', () => {
  const located: PlaceAction = {
    type: 'located',
    position: { ...FAR, accuracy: 5 },
    addressBefore: null,
  };

  it('moves the pin, with one lookup at the place found', () => {
    const state = run(start(), { type: 'locating' }, located);
    expect(state.target?.point).toEqual(FAR);
    expect(getLookupPoint(run(state, moveTo(nudge(FAR))))).toEqual(FAR);
  });

  it('is ignored when the user chose a place while it was being found', () => {
    expect(run(start(), { type: 'locating' }, pick, located).pin).toEqual(pickedPoint);
    expect(run(start(), { type: 'locating' }, moveTo(step(HOME)), located).pin).toEqual(step(HOME));
  });
});
