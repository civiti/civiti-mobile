import { Localization } from '@/constants/localization';
import type { IssueAuthorityResponse, IssueDetailResponse } from '@/types/issues';
import { getIssueUrl } from '@/utils/issue-url';

type BuildMailtoParams = {
  authority: IssueAuthorityResponse;
  issue: IssueDetailResponse;
};

export type EmailParts = {
  to: string;
  subject: string;
  body: string;
};

const { petition } = Localization.email;

/**
 * Build the petition email required by O.G. 27/2002, with the same text as the
 * website and the server. The user fills in the [ ] placeholders in their email app.
 */
export function buildEmailParts({ authority, issue }: BuildMailtoParams): EmailParts {
  const to = authority.email ?? '';

  const subject = petition.subjectTemplate(issue.title ?? '');

  const locationParts = [issue.address];
  if (issue.district) locationParts.push(issue.district);
  const locationString =
    locationParts.filter(Boolean).join(', ') || petition.locationFallback;

  const photoCount = issue.photos?.length ?? 0;
  const photosSection =
    photoCount > 0 ? `${petition.photosAttachment(photoCount)}\n` : '';

  const authorityName = authority.name ?? petition.authorityFallback;

  const body = [
    petition.salutation(authorityName),
    petition.petitionerLine,
    `${petition.issueLabel} ${issue.title ?? ''}\n${petition.locationLabel} ${locationString}`,
    issue.description?.trim(),
    issue.communityImpact?.trim(),
    issue.desiredOutcome?.trim() || petition.defaultDesiredOutcome,
    `${photosSection}${petition.linkPrefix} ${getIssueUrl(issue.id)}`,
    petition.legalParagraph,
    petition.signature,
  ]
    .filter(Boolean)
    .join('\n\n');

  return { to, subject, body };
}
