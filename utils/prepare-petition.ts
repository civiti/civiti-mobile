import type { IssueAuthorityResponse, IssueDetailResponse } from '@/types/issues';

import { buildEmailParts } from './build-mailto';
import { canAttachFiles, type Email } from './compose-email';
import { isEnoughToSend, preparePetitionPhotos } from './petition-photos';

/** Too few of the report's photos could be made ready to attach. */
export class PetitionPhotosError extends Error {
  name = 'PetitionPhotosError';
}

export type Petition = {
  email: Email;
  /** Photos of the report as files on the phone. Empty where the phone cannot attach files. */
  attachments: string[];
  /** How many photos the phone could have attached and are not there, so that the person is told. */
  missingPhotos: number;
};

/**
 * Writes the petition and, where the phone can attach files, gets the photos of the report
 * ready. The text says how many photos are attached, so it is written after them.
 */
export async function preparePetition({
  authority,
  issue,
}: {
  authority: IssueAuthorityResponse;
  issue: IssueDetailResponse;
}): Promise<Petition> {
  const photos = (issue.photos ?? []).filter((photo) => photo.url);
  const canAttach = photos.length > 0 && (await canAttachFiles());
  const attachments = canAttach ? await preparePetitionPhotos(photos) : [];

  if (canAttach && !isEnoughToSend(attachments.length, photos.length)) {
    throw new PetitionPhotosError(`${attachments.length} of ${photos.length} photos are ready`);
  }

  return {
    email: buildEmailParts({ authority, issue, attachedPhotos: attachments.length }),
    attachments,
    missingPhotos: canAttach ? photos.length - attachments.length : 0,
  };
}
