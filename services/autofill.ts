import type { AutofillRequest, AutofillResponse } from '@/types/autofill';
import { normalizeEnum } from '@/utils/normalize-enum';

import { apiClient } from './api-client';

/** The server stops at 30 seconds. After this long, writing by hand is faster. */
const DRAFT_TIMEOUT_MS = 25_000;

/** Proposes a report from JPEG photos given as base64. Nothing is stored. */
export async function autofillFromPhotos(
  photos: string[],
  signal?: AbortSignal,
): Promise<AutofillResponse> {
  const body: AutofillRequest = {
    photos: photos.map((data) => ({ mediaType: 'image/jpeg', data })),
  };
  const draft = await apiClient<AutofillResponse>('/issues/draft-from-photos', {
    method: 'POST',
    body,
    signal,
    timeoutMs: DRAFT_TIMEOUT_MS,
  });
  return {
    ...draft,
    category: draft.category && normalizeEnum(draft.category),
    urgency: draft.urgency && normalizeEnum(draft.urgency),
  };
}
