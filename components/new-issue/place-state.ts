import { isPrecise, type DraftPlace } from '@/store/issue-draft';
import type { PlaceAtPoint, PlaceSuggestion } from '@/types/places';
import type { DevicePosition, LocationProblem } from '@/utils/device-position';
import { getDistanceMeters } from '@/utils/distance';

export type Point = { latitude: number; longitude: number };

/** Where the map opens when nothing says where the problem is. */
export const CITY_CENTER: Point = { latitude: 44.4268, longitude: 26.1025 };

/** Closer than this, the map still shows the same place. */
const SAME_PLACE_METERS = 10;

// ─── Types ──────────────────────────────────────────────────────

export type PlaceState = {
  /** The middle of the map. Null while the map shows a city centre that nobody chose. */
  pin: Point | null;
  /** The point the address and the sector belong to: the pin, without its tiny moves. */
  anchor: Point | null;
  /** True while the map slides away from the anchor. What is known no longer holds. */
  isMoving: boolean;
  /** Where the app itself last took the map. */
  target: {
    point: Point;
    /** Known without asking, for a suggestion. */
    district: string | null;
    isExact: boolean;
  } | null;
  /** An address that was picked, typed or saved. Moving the map never overwrites it. */
  keptAddress: {
    text: string;
    /** The anchor it was chosen for. */
    at: Point | null;
    /** Saved earlier, so it may be just what the pin said then. */
    isSaved: boolean;
    attribution: string | null;
  } | null;
  /** The sector tapped near a border, or saved earlier. Holds until the pin moves. */
  chosenDistrict: string | null;
  location: 'idle' | 'finding' | LocationProblem;
};

export type PlaceAction =
  /** The map started to slide. */
  | { type: 'left' }
  /** The map stopped, moved by the user or by the app. */
  | { type: 'moved'; to: Point; addressBefore: string | null }
  | { type: 'picked'; suggestion: PlaceSuggestion; attribution: string }
  | { type: 'typed'; address: string }
  | { type: 'pinAddressUsed' }
  | { type: 'districtChosen'; district: string }
  | { type: 'locating' }
  | { type: 'located'; position: DevicePosition; addressBefore: string | null };

// ─── State ──────────────────────────────────────────────────────

const toPoint = ({ latitude, longitude }: Point): Point => ({ latitude, longitude });

const isSamePlace = (a: Point | null, b: Point | null): boolean =>
  a != null && b != null && getDistanceMeters(a, b) <= SAME_PLACE_METERS;

export function getStartState({
  initialPlace,
  startPosition,
}: {
  initialPlace: DraftPlace | null;
  startPosition: (Point & { isPrecise: boolean }) | null;
}): PlaceState {
  const start = initialPlace ?? startPosition;
  const point = start && toPoint(start);
  return {
    pin: point,
    anchor: point,
    isMoving: false,
    target: point && {
      point,
      district: null,
      isExact: initialPlace != null || startPosition?.isPrecise === true,
    },
    keptAddress: initialPlace?.address
      ? { text: initialPlace.address, at: point, isSaved: true, attribution: null }
      : null,
    chosenDistrict: initialPlace?.district || null,
    location: 'idle',
  };
}

/** Whether the pin is still where the app put it, so what came with that place still holds. */
const isAtTarget = ({ anchor, target }: PlaceState): boolean =>
  isSamePlace(anchor, target?.point ?? null);

/** A saved address that only repeated what the pin said follows the pin again. */
function keepAddress({ keptAddress }: PlaceState, addressBefore: string | null) {
  return keptAddress?.isSaved && keptAddress.text === addressBefore ? null : keptAddress;
}

/**
 * Nothing here tells a move by hand from one by the app, because Apple Maps does
 * not say. Comparing places is enough: after a move by the app the map stops at
 * the target, and a late event from before it is undone by the one that follows.
 */
export function placeReducer(state: PlaceState, action: PlaceAction): PlaceState {
  switch (action.type) {
    case 'left':
      return state.pin ? { ...state, isMoving: true } : state;
    case 'moved': {
      // The map stops at the city centre when it opens. That is not a choice.
      if (!state.anchor && isSamePlace(CITY_CENTER, action.to)) return state;
      if (isSamePlace(state.anchor, action.to)) {
        return { ...state, pin: action.to, isMoving: false };
      }
      return {
        ...state,
        pin: action.to,
        anchor: action.to,
        isMoving: false,
        keptAddress: keepAddress(state, action.addressBefore),
        chosenDistrict: null,
        location: 'idle',
      };
    }
    case 'picked': {
      const { address, district, isExact } = action.suggestion;
      const point = toPoint(action.suggestion);
      return {
        pin: point,
        anchor: point,
        isMoving: false,
        target: { point, district, isExact },
        keptAddress: { text: address, at: point, isSaved: false, attribution: action.attribution },
        chosenDistrict: null,
        location: 'idle',
      };
    }
    case 'typed':
      return {
        ...state,
        keptAddress: { text: action.address, at: state.anchor, isSaved: false, attribution: null },
      };
    case 'pinAddressUsed':
      return { ...state, keptAddress: null };
    case 'districtChosen':
      return { ...state, chosenDistrict: action.district };
    case 'locating':
      return { ...state, location: 'finding' };
    case 'located': {
      // Finding the phone takes a while. Meanwhile the user may have chosen a place.
      if (state.location !== 'finding') return state;
      if (typeof action.position === 'string') return { ...state, location: action.position };
      const point = toPoint(action.position);
      return {
        pin: point,
        anchor: point,
        isMoving: false,
        target: { point, district: null, isExact: isPrecise(action.position) },
        keptAddress: keepAddress(state, action.addressBefore),
        chosenDistrict: null,
        location: 'idle',
      };
    }
  }
}

// ─── Questions about the place ──────────────────────────────────

/** The point to ask the server about, or null when there is nothing to ask. */
export function getLookupPoint(state: PlaceState): Point | null {
  return isAtTarget(state) && state.target?.district ? null : state.anchor;
}

export type PlaceDescription = {
  /** Null until the place is complete and can be confirmed. */
  place: DraftPlace | null;
  address: string | null;
  district: string | null;
  /** The sectors to choose from near a border, otherwise empty. */
  districtOptions: string[];
  /** What the server found at the pin, when the user kept another address. */
  addressAtPin: string | null;
  isOutside: boolean;
  /** The pin is probably not exactly at the problem yet. */
  needsMove: boolean;
};

/** Puts together what the user chose and `answer`, what the server said about the lookup point. */
export function describePlace(state: PlaceState, answer: PlaceAtPoint | undefined): PlaceDescription {
  const { pin, anchor, keptAddress, chosenDistrict } = state;
  const found = state.isMoving ? undefined : answer;
  const target = !state.isMoving && isAtTarget(state) ? state.target : null;

  const isOutside = found != null && !found.inServiceArea;
  const address = keptAddress?.text ?? found?.address ?? null;
  const foundDistricts = found?.district ? [found.district, ...found.nearbyDistricts] : [];
  // A sector chosen earlier only counts when the pin can really be in it.
  const districtHere = found
    ? (foundDistricts.find((district) => district === chosenDistrict) ?? found.district)
    : chosenDistrict;
  const district = state.isMoving ? null : (target?.district ?? districtHere);

  const hasMovedSince = keptAddress != null && !isSamePlace(keptAddress.at, anchor);
  const isStreetOnly = !keptAddress && found?.address != null && !found.houseNumber;

  return {
    place: pin && address && district ? { ...pin, address, district } : null,
    address,
    district,
    districtOptions: found?.nearDistrictBorder ? foundDistricts : [],
    addressAtPin:
      hasMovedSince && found?.address && found.address !== address ? found.address : null,
    isOutside,
    needsMove: !isOutside && (!pin || (target != null && (!target.isExact || isStreetOnly))),
  };
}
