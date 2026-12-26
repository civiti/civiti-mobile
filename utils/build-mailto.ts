import { Localization } from '@/constants/localization';
import type { IssueAuthorityResponse, IssueDetailResponse } from '@/types/issues';

type BuildMailtoParams = {
  authority: IssueAuthorityResponse;
  issue: IssueDetailResponse;
  /** How many photos travel with the email as attachments. */
  attachedPhotos: number;
};

export type EmailParts = {
  to: string;
  subject: string;
  body: string;
};

const { petition } = Localization.email;

/**
 * Build the petition email required by O.G. 27/2002. The user fills in the [ ]
 * placeholders in their email app.
 *
 * It holds no link: authorities set aside petitions that send them to a website.
 */
export function buildEmailParts({ authority, issue, attachedPhotos }: BuildMailtoParams): EmailParts {
  const to = authority.email ?? '';

  const subject = petition.subjectTemplate(issue.title ?? '');

  const locationParts = [issue.address];
  if (issue.district) locationParts.push(issue.district);
  const locationString =
    locationParts.filter(Boolean).join(', ') || petition.locationFallback;

  const authorityName = authority.name ?? petition.authorityFallback;

  const body = [
    petition.salutation(authorityName),
    petition.petitionerLine,
    `${petition.issueLabel} ${issue.title ?? ''}\n${petition.locationLabel} ${locationString}`,
    issue.description?.trim(),
    issue.communityImpact?.trim(),
    issue.desiredOutcome?.trim() || petition.defaultDesiredOutcome,
    attachedPhotos > 0 && petition.photosAttached(attachedPhotos),
    petition.legalParagraph,
    petition.signature,
  ]
    .filter(Boolean)
    .join('\n\n');

  return { to, subject, body };
}
