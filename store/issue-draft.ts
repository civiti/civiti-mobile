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

/** What the AI can reword on request. */
export type DraftTexts = Pick<DraftFields, 'description' | 'desiredOutcome' | 'communityImpact'>;

export type DraftAuthority = {
  /** Null for one the user typed. */
  authorityId: string | null;
  name: string;
  email: string;
};

export type DraftAutofill = {
  /** The photos of the last run, however it ended. With other photos it is out of date. */
  photoIds: string[];
  /** The photos the text is about. An earlier run than the last one may have written it. */
  textPhotoIds: string[];
  /** 'stopped' when the user preferred to write. */
  status: 'done' | 'failed' | 'stopped';
  isCivicIssue: boolean | null;
  problemType: string | null;
  /** The category that belongs to the problem type. The user may have chosen another one. */
  category: IssueCategory | null;
  filledFields: DraftFieldName[];
  /** Filled in, but worth a second look. */
  unsureFields: DraftFieldName[];
  facesVisible: boolean;
  licensePlatesVisible: boolean;
  /** The photos that show the faces or number plates. Empty when the AI did not say which. */
  privatePhotoIds: string[];
  warning: string | null;
};

export type IssueDraft = {
  photos: DraftPhoto[];
  place: DraftPlace | null;
  fields: DraftFields;
  /** Fields the user changed. Autofill never touches them. */
  editedFields: DraftFieldName[];
  /** What the texts the AI reworded said before. Null once the user edited a text. */
  textsBefore: Partial<DraftTexts> | null;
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
  | { type: 'photosRefused' }
  | { type: 'placeSet'; place: DraftPlace }
  | { type: 'fieldEdited'; change: Partial<DraftFields> }
  | { type: 'textReplaced'; from: Partial<DraftTexts>; to: Partial<DraftTexts> }
  | { type: 'textRestored' }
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
  textsBefore: null,
  autofill: null,
  authorities: [],
  hasEditedAuthorities: false,
};

const NO_AUTHORITIES = {
  authorities: [],
  hasEditedAuthorities: false,
} satisfies Partial<IssueDraft>;

const NO_PLACE = { place: null, ...NO_AUTHORITIES } satisfies Partial<IssueDraft>;

const NOTHING_FOUND: Omit<DraftAutofill, 'photoIds' | 'status'> = {
  textPhotoIds: [],
  isCivicIssue: null,
  problemType: null,
  category: null,
  filledFields: [],
  unsureFields: [],
  facesVisible: false,
  licensePlatesVisible: false,
  privatePhotoIds: [],
  warning: null,
};

const FIELD_NAMES = Object.keys(EMPTY_FIELDS) as DraftFieldName[];
export const TEXT_NAMES = [
  'description',
  'desiredOutcome',
  'communityImpact',
] as const satisfies (keyof DraftTexts)[];

/** Whether a change is about something the AI can reword. */
export const hasText = (change: Partial<DraftFields>): boolean =>
  TEXT_NAMES.some((name) => name in change);

function updatePhoto(draft: IssueDraft, id: string, change: Partial<DraftPhoto>): IssueDraft {
  return {
    ...draft,
    photos: draft.photos.map((photo) => (photo.id === id ? { ...photo, ...change } : photo)),
  };
}

const getEditedFields = ({ fields, editedFields }: IssueDraft) =>
  Object.fromEntries(editedFields.map((name) => [name, fields[name]])) as Partial<DraftFields>;

function applyAutofill(
  draft: IssueDraft,
  photoIds: string[],
  response: AutofillResponse,
): IssueDraft {
  if (response.usedFallback) {
    return endAutofill(draft, photoIds, 'failed', response.warning);
  }

  const { isCivicIssue, confidence, privacy, warning } = response;
  const isWithoutText = response.title == null && response.description == null;
  const answer: AutofillResponse = {
    ...response,
    // Without a public problem the server still sends a kind and an urgency. They mean nothing.
    ...(isCivicIssue === false && { problemType: null, category: null, urgency: null }),
    // The user is told that nothing was written, so nothing may hide in the closed part.
    ...(isWithoutText && { urgency: null, desiredOutcome: null, communityImpact: null }),
  };
  const fields: DraftFields = {
    category: answer.category,
    urgency: answer.urgency ?? EMPTY_FIELDS.urgency,
    title: answer.title ?? '',
    description: answer.description ?? '',
    desiredOutcome: answer.desiredOutcome ?? '',
    communityImpact: answer.communityImpact ?? '',
    ...getEditedFields(draft),
  };
  const filledFields = FIELD_NAMES.filter(
    (name) => answer[name] != null && !draft.editedFields.includes(name),
  );
  const hasText = fields.title !== '' || fields.description !== '';

  return {
    ...draft,
    fields,
    textsBefore: keepTextsBefore(draft, fields),
    ...(!draft.hasEditedAuthorities && NO_AUTHORITIES),
    autofill: {
      photoIds,
      textPhotoIds: photoIds,
      status: hasText || isCivicIssue === false ? 'done' : 'failed',
      isCivicIssue,
      problemType: answer.problemType,
      category: answer.category,
      filledFields,
      unsureFields: filledFields.filter((name) => confidence[name] === 'low'),
      facesVisible: privacy.facesVisible,
      licensePlatesVisible: privacy.licensePlatesVisible,
      privatePhotoIds: privacy.photoIndexes.flatMap((index) => photoIds[index] ?? []),
      warning,
    },
  };
}

/**
 * Puts another wording in place of a text, but never over what was typed in the meantime.
 * Who wrote the text stays as it was: a reworded text about a photo still goes with the
 * photo, and one the AI was not sure of still has to be checked.
 */
function replaceTexts(
  draft: IssueDraft,
  from: Partial<DraftTexts>,
  to: Partial<DraftTexts>,
): IssueDraft {
  const names = TEXT_NAMES.filter(
    (name) => to[name] !== from[name] && draft.fields[name] === from[name],
  );
  if (names.length === 0) return draft;
  const pick = (texts: Partial<DraftTexts>): Partial<DraftTexts> =>
    Object.fromEntries(names.map((name) => [name, texts[name]]));
  return {
    ...draft,
    fields: { ...draft.fields, ...pick(to) },
    // After the second time in a row, the way back still leads to the text before the first.
    textsBefore: { ...pick(from), ...draft.textsBefore },
  };
}

/** The way back for the texts that a change by the app leaves as they are. */
function keepTextsBefore(
  draft: IssueDraft,
  fields: DraftFields,
): Partial<DraftTexts> | null {
  const kept = TEXT_NAMES.filter(
    (name) => draft.textsBefore?.[name] != null && fields[name] === draft.fields[name],
  );
  if (kept.length === 0) return null;
  return Object.fromEntries(kept.map((name) => [name, draft.textsBefore?.[name]]));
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

/** The place belonged to the removed photo, and none that stays is known to be from there. */
function isPlaceOutdated({ place }: IssueDraft, removed: DraftPhoto, kept: DraftPhoto[]): boolean {
  if (!place) return false;
  const isHere = ({ position }: DraftPhoto) =>
    position && getDistanceMeters(position, place) <= MAX_PHOTO_SPREAD_METERS;
  return Boolean(isHere(removed)) && !kept.some(isHere);
}

function removePhoto(draft: IssueDraft, id: string): IssueDraft {
  const photos = draft.photos.filter((photo) => photo.id !== id);
  const removed = draft.photos.find((photo) => photo.id === id);
  // Other photos may show another problem somewhere else.
  const textPhotoIds = draft.autofill?.textPhotoIds ?? [];
  const isTextGone =
    photos.length === 0 || (textPhotoIds.length > 0 && !hasAnyPhoto(photos, textPhotoIds));
  const fieldsWithoutText = { ...EMPTY_FIELDS, ...getEditedFields(draft) };
  const isPlaceGone =
    photos.length === 0 || (removed != null && isPlaceOutdated(draft, removed, photos));
  return {
    ...draft,
    photos,
    ...(isTextGone && {
      fields: fieldsWithoutText,
      textsBefore: keepTextsBefore(draft, fieldsWithoutText),
      autofill: null,
    }),
    ...(isPlaceGone && NO_PLACE),
  };
}

const markPhotos = (draft: IssueDraft, isSent: boolean): IssueDraft => ({
  ...draft,
  photos: draft.photos.map((photo) => ({ ...photo, isSent })),
});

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
    case 'photoRemoved':
      return removePhoto(draft, action.id);
    case 'photoUploaded':
      return updatePhoto(draft, action.id, { uploadedUrl: action.url });
    case 'photosSent':
      return markPhotos(draft, true);
    case 'photosRefused':
      return markPhotos(draft, false);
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
        ...(hasText(action.change) && { textsBefore: null }),
        // Suggested for the category before. If the new suggestions fail, none is better.
        ...(names.includes('category') && !draft.hasEditedAuthorities && NO_AUTHORITIES),
        autofill: draft.autofill && {
          ...draft.autofill,
          unsureFields: draft.autofill.unsureFields.filter((name) => !names.includes(name)),
        },
      };
    }
    case 'textReplaced':
      return replaceTexts(draft, action.from, action.to);
    case 'textRestored':
      return { ...draft, fields: { ...draft.fields, ...draft.textsBefore }, textsBefore: null };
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

export const hasAnyPhoto = (photos: DraftPhoto[], ids: string[]): boolean =>
  photos.some(({ id }) => ids.includes(id));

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
const DRAFT_VERSION = 3;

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
