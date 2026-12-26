import type { IssueAuthorityResponse, IssueDetailResponse, IssuePhotoResponse } from '@/types/issues';

import { buildEmailParts } from './build-mailto';
import type { Email, MailRoute } from './compose-email';
import { isEnoughToSend, preparePetitionPhotos } from './petition-photos';

/** Too few of the report's photos could be made ready to attach. */
export class PetitionPhotosError extends Error {
  name = 'PetitionPhotosError';
}

export type Petition = {
  email: Email;
  /** Photos of the report as files on the phone. Empty on a way that carries no files. */
  attachments: string[];
  /** How many photos should have been attached and are not there, so that the person is told. */
  missingPhotos: number;
};

/** The photos of a report that have an address, which are the ones an email can carry. */
export function getPetitionPhotos(issue: IssueDetailResponse): IssuePhotoResponse[] {
  return (issue.photos ?? []).filter((photo) => photo.url);
}

/**
 * Writes the petition and, on the way that carries files, gets the photos of the report
 * ready. The text names only photos that the app attaches itself, so it is written after them.
 */
export async function preparePetition({
  authority,
  issue,
  route,
}: {
  authority: IssueAuthorityResponse;
  issue: IssueDetailResponse;
  route: MailRoute;
}): Promise<Petition> {
  const photos = route.kind === 'composer' ? getPetitionPhotos(issue) : [];
  const attachments = await preparePetitionPhotos(photos);

  if (!isEnoughToSend(attachments.length, photos.length)) {
    throw new PetitionPhotosError(`${attachments.length} of ${photos.length} photos are ready`);
  }

  return {
    email: buildEmailParts({ authority, issue, attachedPhotos: attachments.length }),
    attachments,
    missingPhotos: photos.length - attachments.length,
  };
}
