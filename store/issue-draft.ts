import type { IssueCategory } from '@/constants/enums';
import { UrgencyLevel } from '@/constants/enums';
import type { AutofillResponse } from '@/types/autofill';
import { getDistanceMeters } from '@/utils/distance';

/** Photos of one problem are taken close together. Further apart, their place is unclear. */
const MAX_PHOTO_SPREAD_METERS = 150;
/** A less accurate position is only good enough to centre the map. */
const PRECISE_ACCURACY_METERS = 50;
/** Closer than this, only the map settled: it never stops at exactly the same point. */
const SAME_PIN_METERS = 1;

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
  /** It was part of a report that may have arrived, so storage must keep it. */
  isSent?: boolean;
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
  /** 'stopped' when the user preferred to write. */
  status: 'done' | 'failed' | 'stopped';
  isCivicIssue: boolean | null;
  problemType: string | null;
  /** The category that belongs to the problem type. The user may have chosen another one. */
  category: IssueCategory | null;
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
  | { type: 'photoLocated'; id: string; position: DraftPosition }
  | { type: 'photoRemoved'; id: string }
  | { type: 'photoUploaded'; id: string; url: string }
  | { type: 'photosSent' }
  | { type: 'placeSet'; place: DraftPlace }
  | { type: 'fieldEdited'; change: Partial<DraftFields> }
  | { type: 'autofilled'; photoIds: string[]; response: AutofillResponse }
  | { type: 'autofillFailed'; photoIds: string[]; warning: string }
  | { type: 'autofillStopped'; photoIds: string[] }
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

const NO_PLACE = {
  place: null,
  authorities: [],
  hasEditedAuthorities: false,
} satisfies Partial<IssueDraft>;

const NOTHING_FOUND: Omit<DraftAutofill, 'photoIds' | 'status'> = {
  isCivicIssue: null,
  problemType: null,
  category: null,
  unsureFields: [],
  facesVisible: false,
  licensePlatesVisible: false,
  warning: null,
};

const FIELD_NAMES = Object.keys(EMPTY_FIELDS) as DraftFieldName[];

function updatePhoto(draft: IssueDraft, id: string, change: Partial<DraftPhoto>): IssueDraft {
  return {
    ...draft,
    photos: draft.photos.map((photo) => (photo.id === id ? { ...photo, ...change } : photo)),
  };
}

function applyAutofill(
  draft: IssueDraft,
  photoIds: string[],
  response: AutofillResponse,
): IssueDraft {
  if (response.usedFallback) {
    return endAutofill(draft, photoIds, 'failed', response.warning);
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
      status: 'done',
      isCivicIssue: response.isCivicIssue,
      problemType: response.problemType,
      category: response.category,
      unsureFields: FIELD_NAMES.filter(
        (name) => !isEdited(name) && response[name] != null && response.confidence[name] === 'low',
      ),
      facesVisible: response.privacy.facesVisible,
      licensePlatesVisible: response.privacy.licensePlatesVisible,
      warning: response.warning,
    },
  };
}

/** Ends a run without an answer. What an earlier run filled in stays, with what it knew. */
function endAutofill(
  draft: IssueDraft,
  photoIds: string[],
  status: 'failed' | 'stopped',
  warning: string | null = null,
): IssueDraft {
  return { ...draft, autofill: { ...(draft.autofill ?? NOTHING_FOUND), photoIds, status, warning } };
}

const isSamePlace = (a: DraftPlace, b: DraftPlace): boolean =>
  a.address === b.address &&
  a.district === b.district &&
  getDistanceMeters(a, b) < SAME_PIN_METERS;

export function draftReducer(draft: IssueDraft, action: DraftAction): IssueDraft {
  switch (action.type) {
    case 'restored':
      return action.draft;
    case 'cleared':
      return EMPTY_DRAFT;
    case 'photoAdded':
      return { ...draft, photos: [...draft.photos, action.photo] };
    case 'photoLocated':
      return updatePhoto(draft, action.id, { position: action.position });
    case 'photoRemoved': {
      const photos = draft.photos.filter((photo) => photo.id !== action.id);
      // The next photos may be taken somewhere else.
      return { ...draft, photos, ...(photos.length === 0 && NO_PLACE) };
    }
    case 'photoUploaded':
      return updatePhoto(draft, action.id, { uploadedUrl: action.url });
    case 'photosSent':
      return { ...draft, photos: draft.photos.map((photo) => ({ ...photo, isSent: true })) };
    case 'placeSet': {
      const { place } = draft;
      if (place && isSamePlace(place, action.place)) return draft;
      // Authorities belong to a sector, so a choice made for another one no longer fits.
      const isSameDistrict = place?.district === action.place.district;
      return { ...draft, ...(!isSameDistrict && NO_PLACE), place: action.place };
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
      return endAutofill(draft, action.photoIds, 'failed', action.warning);
    case 'autofillStopped':
      return endAutofill(draft, action.photoIds, 'stopped');
    case 'authoritiesSuggested':
      return draft.hasEditedAuthorities ? draft : { ...draft, authorities: action.authorities };
    case 'authoritiesEdited':
      return { ...draft, authorities: action.authorities, hasEditedAuthorities: true };
  }
}

// ─── Questions about a draft ────────────────────────────────────

/** Whether a position is good enough to put the pin there. */
export const isPrecise = ({ accuracy }: Pick<DraftPosition, 'accuracy'>): boolean =>
  accuracy == null || accuracy <= PRECISE_ACCURACY_METERS;

/**
 * The kind of problem the AI saw. The server puts it before the category, so it
 * must not count once the user chose another category.
 */
export const getProblemType = ({ autofill, fields }: IssueDraft): string | null =>
  autofill && autofill.category === fields.category ? autofill.problemType : null;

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
  return { ...first, isPrecise: isPrecise(first) };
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
