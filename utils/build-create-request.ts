import { Localization } from '@/constants/localization';
import { MIN_ISSUE_DESCRIPTION_LENGTH } from '@/constants/validation';
import type { IssueDraft } from '@/store/issue-draft';
import type { CreateIssueRequest } from '@/types/issues';

import { getAuthorityProblem } from './authority-problem';

export type DraftGap = 'photos' | 'place' | 'category' | 'title' | 'description' | 'authorities';

/** What the user still has to add before sending, by where it is on the screen. */
export function getDraftGaps(draft: IssueDraft): Partial<Record<DraftGap, string>> {
  const text = Localization.newIssue;
  const { photos, place, fields, authorities } = draft;
  const authorityGap =
    authorities.length === 0 ? text.missingAuthority : getAuthorityProblem(toAuthorityInput(draft));

  return {
    ...(photos.length === 0 && { photos: text.missingPhoto }),
    ...(!place && { place: text.missingPlace }),
    ...(!fields.category && { category: text.missingCategory }),
    ...(!fields.title.trim() && { title: text.missingTitle }),
    ...(fields.description.trim().length < MIN_ISSUE_DESCRIPTION_LENGTH && {
      description: text.shortDescription(MIN_ISSUE_DESCRIPTION_LENGTH),
    }),
    ...(authorityGap && { authorities: authorityGap }),
  };
}

const toAuthorityInput = ({ authorities }: IssueDraft) =>
  authorities.map(({ authorityId, name, email }) =>
    authorityId
      ? { authorityId, customName: null, customEmail: null }
      : { authorityId: null, customName: name, customEmail: email },
  );

/** The finished report as the server expects it, or null while something is missing. */
export function buildCreateRequest(draft: IssueDraft): CreateIssueRequest | null {
  const { photos, place, fields } = draft;
  const photoUrls = photos.flatMap((photo) => photo.uploadedUrl ?? []);
  if (!place || !fields.category || photoUrls.length < photos.length) return null;
  if (Object.keys(getDraftGaps(draft)).length > 0) return null;

  return {
    title: fields.title.trim(),
    description: fields.description.trim(),
    category: fields.category,
    urgency: fields.urgency,
    desiredOutcome: fields.desiredOutcome.trim() || null,
    communityImpact: fields.communityImpact.trim() || null,
    ...place,
    authorities: toAuthorityInput(draft),
    photoUrls,
  };
}
