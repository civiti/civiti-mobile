import type { IssueDetailResponse, UpdateIssueRequest } from '@/types/issues';

type IssueChanges = Pick<UpdateIssueRequest, 'title' | 'description' | 'photoUrls'>;

/** The issue's photos in display order, the primary one first. */
export function getPhotoUrls(issue: IssueDetailResponse): string[] {
  return [...(issue.photos ?? [])]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    .map((photo) => photo.url)
    .filter((url): url is string => url != null);
}

/**
 * Build the request that saves an edited issue.
 *
 * Saving replaces the whole issue, so everything the form does not show is
 * copied from `issue`, the version the user started from.
 */
export function buildUpdateRequest(
  issue: IssueDetailResponse,
  changes: IssueChanges,
): UpdateIssueRequest {
  return {
    category: issue.category,
    address: issue.address ?? '',
    district: issue.district ?? '',
    latitude: issue.latitude,
    longitude: issue.longitude,
    urgency: issue.urgency,
    desiredOutcome: issue.desiredOutcome,
    communityImpact: issue.communityImpact,
    authorities: (issue.authorities ?? []).map((authority) =>
      authority.isPredefined && authority.authorityId
        ? { authorityId: authority.authorityId, customName: null, customEmail: null }
        : { authorityId: null, customName: authority.name, customEmail: authority.email },
    ),
    ...changes,
    resubmit: true,
    // Sent back unchanged: the server compares it with the stored time, which
    // is more precise than a Date.
    expectedUpdatedAt: issue.updatedAt,
  };
}
