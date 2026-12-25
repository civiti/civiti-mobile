import type { IssueCategory } from '@/constants/enums';

export type AuthorityListResponse = {
  id: string;
  name: string | null;
  email: string | null;
  city: string | null;
  district: string | null;
}

export type AuthorityResponse = {
  id: string;
  name: string | null;
  email: string | null;
  county: string | null;
  city: string | null;
  district: string | null;
  isActive: boolean;
  createdAt: string;
}

export type GetAuthoritiesParams = {
  city?: string;
  district?: string;
  search?: string;
}

export type SuggestedAuthorityResponse = AuthorityListResponse & {
  /** False for one that fits only sometimes: offer it, but don't choose it. */
  preselected: boolean;
}

export type GetSuggestedAuthoritiesParams = {
  district: string;
  problemType: string | null;
  category: IssueCategory | null;
}

export type CategoryResponse = {
  value: string | null;
  label: string | null;
}
