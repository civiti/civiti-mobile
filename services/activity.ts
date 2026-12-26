import type { PagedResult } from '@/types/api';
import type { ActivityResponse, GetActivitiesParams } from '@/types/activity';

import { normalizeEnum } from '@/utils/normalize-enum';

import { apiClient } from './api-client';

/** The server sends the types in camelCase. */
function normalizeTypes(page: PagedResult<ActivityResponse>): PagedResult<ActivityResponse> {
  return {
    ...page,
    items: page.items?.map((item) => ({ ...item, type: normalizeEnum(item.type) })) ?? null,
  };
}

export async function getRecentActivities(
  params?: GetActivitiesParams,
): Promise<PagedResult<ActivityResponse>> {
  return normalizeTypes(
    await apiClient<PagedResult<ActivityResponse>>('/activity', {
      authenticated: false,
      params: { ...params },
    }),
  );
}

export async function getUserActivities(
  params?: GetActivitiesParams,
): Promise<PagedResult<ActivityResponse>> {
  return normalizeTypes(
    await apiClient<PagedResult<ActivityResponse>>('/activity/my', { params: { ...params } }),
  );
}
