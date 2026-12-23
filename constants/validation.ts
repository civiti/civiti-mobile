/** Basic email format check — not RFC 5322 compliant but catches common typos. */
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MIN_PASSWORD_LENGTH = 6;

/** Limits of the server for the text and authorities of an issue. */
export const MIN_ISSUE_DESCRIPTION_LENGTH = 10;
export const MAX_AUTHORITIES = 5;
