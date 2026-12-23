import { Localization } from '@/constants/localization';
import { MAX_AUTHORITIES } from '@/constants/validation';
import type { IssueAuthorityInput } from '@/types/issues';

/**
 * Why the server would refuse this choice of authorities, or null when it is fine.
 * An issue made on the website can hold either mistake.
 */
export function getAuthorityProblem(authorities: IssueAuthorityInput[]): string | null {
  if (authorities.length > MAX_AUTHORITIES) {
    return Localization.newIssue.maxAuthorities(MAX_AUTHORITIES);
  }
  const emails = authorities.flatMap((a) => a.customEmail?.trim().toLowerCase() || []);
  return new Set(emails).size < emails.length ? Localization.newIssue.duplicateAuthorities : null;
}
