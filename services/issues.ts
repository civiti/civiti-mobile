import { API_BASE_URL } from '@/constants/api';
import type { PagedResult } from '@/types/api';
import type {
  CreateIssueRequest,
  CreateIssueResponse,
  GetIssuesParams,
  IssueDetailResponse,
  IssueListResponse,
} from '@/types/issues';

import { normalizeEnum } from '@/utils/normalize-enum';

import { apiClient } from './api-client';
import { denormalizeBody, denormalizeParams, normalizeIssueDetail, normalizePagedIssues } from './normalize-issue';

export async function getIssues(
  params?: GetIssuesParams,
): Promise<PagedResult<IssueListResponse>> {
  const page = await apiClient<PagedResult<IssueListResponse>>('/issues', { authOptional: true, params: denormalizeParams(params) });
  return normalizePagedIssues(page);
}

export async function getIssueById(id: string): Promise<IssueDetailResponse> {
  const issue = await apiClient<IssueDetailResponse>(`/issues/${id}`, { authOptional: true });
  return normalizeIssueDetail(issue);
}

export async function createIssue(
  data: CreateIssueRequest,
): Promise<CreateIssueResponse> {
  const response = await apiClient<CreateIssueResponse>('/issues', { method: 'POST', body: denormalizeBody(data) });
  return response.status ? { ...response, status: normalizeEnum(response.status) } : response;
}

export function voteForIssue(id: string): Promise<void> {
  return apiClient(`/issues/${id}/vote`, { method: 'POST' });
}

export function removeVoteFromIssue(id: string): Promise<void> {
  return apiClient(`/issues/${id}/vote`, { method: 'DELETE' });
}

export function confirmEmailSent(id: string): Promise<void> {
  return apiClient(`/issues/${id}/email-sent`, { method: 'POST' });
}

export function generateIssuePosterUrl(id: string): string {
  return `${API_BASE_URL}/issues/${id}/poster`;
}
