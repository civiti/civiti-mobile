import { Localization } from '@/constants/localization';
import { MIN_ISSUE_DESCRIPTION_LENGTH } from '@/constants/validation';
import type { IssueDraft } from '@/store/issue-draft';
import type { CreateIssueRequest } from '@/types/issues';

import { getAuthorityProblem } from './authority-problem';

export type DraftGap = 'photos' | 'place' | 'category' | 'title' | 'description' | 'authorities';
export type DraftGaps = Partial<Record<DraftGap, string>>;

/** What the user still has to add before sending, by where it is on the screen. */
export function getDraftGaps({ photos, place, fields, authorities }: IssueDraft): DraftGaps {
  const text = Localization.newIssue;
  const authorityGap =
    authorities.length === 0 ? text.missingAuthority : getAuthorityProblem(authorities);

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

/** Everything but the photos, or null while the place or the category is missing. */
export function buildContent({ place, fields, authorities }: IssueDraft) {
  if (!place || !fields.category) return null;
  return {
    title: fields.title.trim(),
    description: fields.description.trim(),
    category: fields.category,
    urgency: fields.urgency,
    desiredOutcome: fields.desiredOutcome.trim() || null,
    communityImpact: fields.communityImpact.trim() || null,
    address: place.address,
    district: place.district,
    latitude: place.latitude,
    longitude: place.longitude,
    authorities: authorities.map(({ authorityId, name, email }) =>
      authorityId
        ? { authorityId, customName: null, customEmail: null }
        : { authorityId: null, customName: name, customEmail: email },
    ),
  };
}

/** The finished report as the server expects it, or null while something is missing. */
export function buildCreateRequest(draft: IssueDraft): CreateIssueRequest | null {
  const content = buildContent(draft);
  const photoUrls = draft.photos.flatMap((photo) => photo.uploadedUrl ?? []);
  if (!content || photoUrls.length < draft.photos.length) return null;
  if (Object.keys(getDraftGaps(draft)).length > 0) return null;
  return { ...content, photoUrls };
}
