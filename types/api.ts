export type PagedResult<T> = {
  items: T[] | null;
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * The server's own errors use `error`, validation errors `title` and `errors`,
 * and a deleted account `detail`. Votes and sent emails answer with a bare string.
 */
export type ApiErrorResponse = {
  error?: string;
  code?: string;
  requestId?: string;
  title?: string;
  detail?: string;
  errors?: Record<string, string[]>;
}

export type PaginationParams = {
  page?: number;
  pageSize?: number;
}

export type SortParams = {
  sortBy?: string;
  sortDescending?: boolean;
}
