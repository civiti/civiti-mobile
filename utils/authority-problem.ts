import { Localization } from '@/constants/localization';
import { MAX_AUTHORITIES } from '@/constants/validation';
import type { DraftAuthority } from '@/store/issue-draft';

/**
 * Why the server would refuse this choice of authorities, or null when it is fine.
 * An issue made on the website can hold either mistake. Only authorities typed by
 * the user are compared: the server accepts the address of a known one next to them.
 */
export function getAuthorityProblem(authorities: DraftAuthority[]): string | null {
  if (authorities.length > MAX_AUTHORITIES) {
    return Localization.newIssue.maxAuthorities(MAX_AUTHORITIES);
  }
  const emails = authorities
    .filter(({ authorityId }) => !authorityId)
    .flatMap(({ email }) => email.trim().toLowerCase() || []);
  return new Set(emails).size < emails.length ? Localization.newIssue.duplicateAuthorities : null;
}
