import type {
  AuthorityListResponse,
  AuthorityResponse,
  GetAuthoritiesParams,
  GetSuggestedAuthoritiesParams,
  SuggestedAuthorityResponse,
} from '@/types/authorities';
import { denormalizeEnum } from '@/utils/normalize-enum';

import { apiClient } from './api-client';

export function getAuthorities(
  params?: GetAuthoritiesParams,
): Promise<AuthorityListResponse[]> {
  return apiClient('/authorities', { authenticated: false, params: { ...params } });
}

/** The authorities that usually handle a kind of problem in a sector, at most 5. */
export function getSuggestedAuthorities({
  district,
  problemType,
  category,
}: GetSuggestedAuthoritiesParams): Promise<SuggestedAuthorityResponse[]> {
  return apiClient('/authorities/suggested', {
    authenticated: false,
    params: { district, problemType, category: category && denormalizeEnum(category) },
  });
}

export function getAuthorityById(id: string): Promise<AuthorityResponse> {
  return apiClient(`/authorities/${id}`, { authenticated: false });
}
