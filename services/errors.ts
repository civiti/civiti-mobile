type ApiErrorDetails = {
  requestId?: string;
  /** Stable identifier of the reason, when the server gives one */
  code?: string;
  /** Validation messages by field name */
  fieldErrors?: Record<string, string[]>;
};

export class ApiError extends Error {
  readonly status: number;
  readonly requestId?: string;
  readonly code?: string;
  readonly fieldErrors?: Record<string, string[]>;

  constructor(status: number, message: string, details: ApiErrorDetails = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.requestId = details.requestId;
    this.code = details.code;
    this.fieldErrors = details.fieldErrors;
  }
}

export class AuthError extends Error {
  constructor(message = 'Authentication required') {
    super(message);
    this.name = 'AuthError';
  }
}

export class NetworkError extends Error {
  constructor() {
    super('Network request failed');
    this.name = 'NetworkError';
  }
}
