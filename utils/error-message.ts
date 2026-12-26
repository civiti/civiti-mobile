import { Localization } from '@/constants/localization';
import { ApiError, AuthError, NetworkError } from '@/services/errors';

const { auth, errors } = Localization;

/**
 * Turn a failed request into a text for the user.
 *
 * The server explains errors in English, so known reasons are looked up here.
 * `fallback` is shown when the reason is unknown.
 */
export function getErrorMessage(error: unknown, fallback: string = errors.generic): string {
  if (error instanceof NetworkError) return errors.noConnection;
  if (error instanceof AuthError) return errors.signInAgain;
  if (!(error instanceof ApiError)) return fallback;

  const reason = (error.code && errors.codes[error.code]) || errors.reasons[error.message];
  if (reason) return reason;

  for (const field of Object.keys(error.fieldErrors ?? {})) {
    const message = errors.fields[field.toLowerCase()];
    if (message) return message;
  }

  switch (error.status) {
    case 401:
      return errors.signInAgain;
    case 403:
      return errors.noPermission;
    case 404:
      return errors.notFound;
    case 429:
      return errors.tooManyRequests;
    default:
      return fallback;
  }
}

/** Why Supabase refused to sign someone in or to send an email. It returns these errors, it doesn't throw them. */
export function getAuthErrorMessage(error: { code?: string; status?: number }): string {
  if (error.status === 0) return errors.noConnection;
  if (error.status === 429) return errors.tooManyRequests;
  if (error.code === 'invalid_credentials') return auth.errors.invalidCredentials;
  if (error.code === 'email_not_confirmed') return auth.errors.emailNotConfirmed;
  return errors.generic;
}
