/** Basic email format check — not RFC 5322 compliant but catches common typos. */
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MIN_PASSWORD_LENGTH = 6;

/** Limits of the server for an issue. */
export const MAX_ISSUE_PHOTOS = 8;
/** Shorter than the 200 the server takes, as on the website. The AI may use all 200. */
export const MAX_ISSUE_TITLE_LENGTH = 150;
export const MIN_ISSUE_DESCRIPTION_LENGTH = 10;
export const MAX_ISSUE_DESCRIPTION_LENGTH = 2000;
export const MAX_ISSUE_NOTE_LENGTH = 1000;
export const MAX_AUTHORITIES = 5;

/** Photos the server reads for a draft: the first ones of the report. */
export const MAX_DRAFT_PHOTOS = 4;
