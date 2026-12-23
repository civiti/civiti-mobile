import { EMPTY_DRAFT, type IssueDraft } from '@/store/issue-draft';
import type { IssueDetailResponse, UpdateIssueRequest } from '@/types/issues';

import { buildContent } from './build-create-request';

/** The issue's photos in display order, the primary one first. */
export function getPhotoUrls(issue: IssueDetailResponse): string[] {
  return [...(issue.photos ?? [])]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    .map((photo) => photo.url)
    .filter((url): url is string => url != null);
}

/** The issue as the form edits it. Its photos are already on the server, so they stay apart. */
export function toDraft(issue: IssueDetailResponse): IssueDraft {
  return {
    ...EMPTY_DRAFT,
    fields: {
      category: issue.category,
      urgency: issue.urgency,
      title: issue.title ?? '',
      description: issue.description ?? '',
      desiredOutcome: issue.desiredOutcome ?? '',
      communityImpact: issue.communityImpact ?? '',
    },
    place: {
      address: issue.address ?? '',
      district: issue.district ?? '',
      latitude: issue.latitude,
      longitude: issue.longitude,
    },
    authorities: (issue.authorities ?? []).map(({ authorityId, isPredefined, name, email }) => ({
      authorityId: isPredefined ? authorityId : null,
      name: name ?? '',
      email: email ?? '',
    })),
    // Chosen once already, so a suggestion must not replace them.
    hasEditedAuthorities: true,
  };
}

/** The request that saves an edited issue. `issue` is the version the user started from. */
export function buildUpdateRequest(
  issue: IssueDetailResponse,
  draft: IssueDraft,
  photoUrls: string[],
): UpdateIssueRequest | null {
  const content = buildContent(draft);
  return (
    content && {
      ...content,
      photoUrls,
      resubmit: true,
      // Sent back unchanged: the server compares it with the stored time, which
      // is more precise than a Date.
      expectedUpdatedAt: issue.updatedAt,
    }
  );
}

/** Whether saving would change nothing. The order of the authorities has no meaning. */
export function isUnchanged(
  issue: IssueDetailResponse,
  draft: IssueDraft,
  photoUrls: string[],
): boolean {
  const describe = (request: UpdateIssueRequest | null) =>
    JSON.stringify({
      ...request,
      authorities: request?.authorities?.map((authority) => JSON.stringify(authority)).sort(),
    });
  return (
    describe(buildUpdateRequest(issue, draft, photoUrls)) ===
    describe(buildUpdateRequest(issue, toDraft(issue), getPhotoUrls(issue)))
  );
}
