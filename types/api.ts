export type PagedResult<T> = {
  items: T[] | null;
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** The server's own errors use `error`; validation errors use `title` and `errors`. */
export type ApiErrorResponse = {
  error?: string;
  code?: string;
  requestId?: string;
  title?: string;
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
