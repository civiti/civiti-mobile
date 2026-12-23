import type { IssueCategory } from '@/constants/enums';
import { UrgencyLevel } from '@/constants/enums';
import type { AutofillResponse } from '@/types/autofill';
import { getDistanceMeters } from '@/utils/distance';

/** Photos of one problem are taken close together. Further apart, their place is unclear. */
const MAX_PHOTO_SPREAD_METERS = 150;
/** A less accurate position is only good enough to centre the map. */
const PRECISE_ACCURACY_METERS = 50;

// ─── Types ──────────────────────────────────────────────────────

export type DraftPosition = {
  latitude: number;
  longitude: number;
  /** In meters. Null when the source does not say. */
  accuracy: number | null;
};

export type DraftPhoto = {
  id: string;
  /** Name only: iOS moves the app's folder on every update, so a full path would break. */
  fileName: string;
  /** Where the photo was taken, when known. */
  position: DraftPosition | null;
  uploadedUrl: string | null;
};

export type DraftPlace = {
  latitude: number;
  longitude: number;
  address: string;
  district: string;
};

export type DraftFields = {
  category: IssueCategory | null;
  urgency: UrgencyLevel;
  title: string;
  description: string;
  desiredOutcome: string;
  communityImpact: string;
};

export type DraftFieldName = keyof DraftFields;

export type DraftAuthority = {
  /** Null for one the user typed. */
  authorityId: string | null;
  name: string;
  email: string;
};

export type DraftAutofill = {
  /** The photos it was made from. With other photos it is out of date. */
  photoIds: string[];
  hasFailed: boolean;
  isCivicIssue: boolean | null;
  problemType: string | null;
  /** Filled in, but worth a second look. */
  unsureFields: DraftFieldName[];
  facesVisible: boolean;
  licensePlatesVisible: boolean;
  warning: string | null;
};

export type IssueDraft = {
  photos: DraftPhoto[];
  place: DraftPlace | null;
  fields: DraftFields;
  /** Fields the user changed. Autofill never touches them. */
  editedFields: DraftFieldName[];
  autofill: DraftAutofill | null;
  authorities: DraftAuthority[];
  /** True once the user changed the list, so suggestions no longer replace it. */
  hasEditedAuthorities: boolean;
};

export type DraftAction =
  | { type: 'restored'; draft: IssueDraft }
  | { type: 'cleared' }
  | { type: 'photoAdded'; photo: DraftPhoto }
  | { type: 'photoRemoved'; id: string }
  | { type: 'photoUploaded'; id: string; url: string }
  | { type: 'placeSet'; place: DraftPlace }
  | { type: 'fieldEdited'; change: Partial<DraftFields> }
  | { type: 'autofilled'; photoIds: string[]; response: AutofillResponse }
  | { type: 'autofillFailed'; photoIds: string[]; warning: string }
  | { type: 'authoritiesSuggested'; authorities: DraftAuthority[] }
  | { type: 'authoritiesEdited'; authorities: DraftAuthority[] };

// ─── State ──────────────────────────────────────────────────────

const EMPTY_FIELDS: DraftFields = {
  category: null,
  urgency: UrgencyLevel.Medium,
  title: '',
  description: '',
  desiredOutcome: '',
  communityImpact: '',
};

export const EMPTY_DRAFT: IssueDraft = {
  photos: [],
  place: null,
  fields: EMPTY_FIELDS,
  editedFields: [],
  autofill: null,
  authorities: [],
  hasEditedAuthorities: false,
};

const FIELD_NAMES = Object.keys(EMPTY_FIELDS) as DraftFieldName[];

function applyAutofill(
  draft: IssueDraft,
  photoIds: string[],
  response: AutofillResponse,
): IssueDraft {
  if (response.usedFallback) {
    return failAutofill(draft, photoIds, response.warning);
  }

  const proposed: DraftFields = {
    category: response.category,
    urgency: response.urgency ?? EMPTY_FIELDS.urgency,
    title: response.title ?? '',
    description: response.description ?? '',
    desiredOutcome: response.desiredOutcome ?? '',
    communityImpact: response.communityImpact ?? '',
  };
  const isEdited = (name: DraftFieldName) => draft.editedFields.includes(name);
  const kept = Object.fromEntries(
    draft.editedFields.map((name) => [name, draft.fields[name]]),
  ) as Partial<DraftFields>;

  return {
    ...draft,
    fields: { ...proposed, ...kept },
    autofill: {
      photoIds,
      hasFailed: false,
      isCivicIssue: response.isCivicIssue,
      problemType: response.problemType,
      unsureFields: FIELD_NAMES.filter(
        (name) => !isEdited(name) && response[name] != null && response.confidence[name] === 'low',
      ),
      facesVisible: response.privacy.facesVisible,
      licensePlatesVisible: response.privacy.licensePlatesVisible,
      warning: response.warning,
    },
  };
}

function failAutofill(draft: IssueDraft, photoIds: string[], warning: string | null): IssueDraft {
  return {
    ...draft,
    autofill: {
      photoIds,
      hasFailed: true,
      isCivicIssue: null,
      problemType: null,
      unsureFields: [],
      facesVisible: false,
      licensePlatesVisible: false,
      warning,
    },
  };
}

export function draftReducer(draft: IssueDraft, action: DraftAction): IssueDraft {
  switch (action.type) {
    case 'restored':
      return action.draft;
    case 'cleared':
      return EMPTY_DRAFT;
    case 'photoAdded':
      return { ...draft, photos: [...draft.photos, action.photo] };
    case 'photoRemoved':
      return { ...draft, photos: draft.photos.filter((photo) => photo.id !== action.id) };
    case 'photoUploaded':
      return {
        ...draft,
        photos: draft.photos.map((photo) =>
          photo.id === action.id ? { ...photo, uploadedUrl: action.url } : photo,
        ),
      };
    case 'placeSet': {
      // Authorities belong to a sector, so a choice made for another one no longer fits.
      const isSameDistrict = draft.place?.district === action.place.district;
      return {
        ...draft,
        place: action.place,
        authorities: isSameDistrict ? draft.authorities : [],
        hasEditedAuthorities: isSameDistrict && draft.hasEditedAuthorities,
      };
    }
    case 'fieldEdited': {
      const names = Object.keys(action.change) as DraftFieldName[];
      return {
        ...draft,
        fields: { ...draft.fields, ...action.change },
        editedFields: [...new Set([...draft.editedFields, ...names])],
        autofill: draft.autofill && {
          ...draft.autofill,
          unsureFields: draft.autofill.unsureFields.filter((name) => !names.includes(name)),
        },
      };
    }
    case 'autofilled':
      return applyAutofill(draft, action.photoIds, action.response);
    case 'autofillFailed':
      return failAutofill(draft, action.photoIds, action.warning);
    case 'authoritiesSuggested':
      return draft.hasEditedAuthorities ? draft : { ...draft, authorities: action.authorities };
    case 'authoritiesEdited':
      return { ...draft, authorities: action.authorities, hasEditedAuthorities: true };
  }
}

// ─── Questions about a draft ────────────────────────────────────

/**
 * Where the map should open: where the first photo was taken. Null when no photo
 * says, or when they disagree. `isPrecise` tells whether the pin can be trusted.
 */
export function getStartPosition(
  photos: DraftPhoto[],
): (DraftPosition & { isPrecise: boolean }) | null {
  const positions = photos.flatMap((photo) => photo.position ?? []);
  if (positions.length === 0) return null;
  const [first] = positions;
  if (positions.some((other) => getDistanceMeters(first, other) > MAX_PHOTO_SPREAD_METERS)) {
    return null;
  }
  return { ...first, isPrecise: first.accuracy == null || first.accuracy <= PRECISE_ACCURACY_METERS };
}

// ─── Saved form ─────────────────────────────────────────────────

/** Raise it when the shape of IssueDraft changes. Older drafts are then dropped. */
const DRAFT_VERSION = 1;

export function serializeDraft(draft: IssueDraft): string {
  return JSON.stringify({ version: DRAFT_VERSION, draft });
}

/** The saved draft, or null when it is missing, damaged or from another version. */
export function parseDraft(raw: string | null): IssueDraft | null {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as { version?: unknown; draft?: IssueDraft } | null;
    return saved?.version === DRAFT_VERSION && Array.isArray(saved.draft?.photos)
      ? saved.draft
      : null;
  } catch {
    return null;
  }
}
