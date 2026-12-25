import { Localization } from '@/constants/localization';
import { ApiError, AuthError, NetworkError } from '@/services/errors';
import { getErrorMessage, getSignInErrorMessage } from '@/utils/error-message';

const { errors } = Localization;

it.each<[string, unknown, string | undefined]>([
  ['no connection', new NetworkError(), errors.noConnection],
  ['no session', new AuthError(), errors.signInAgain],
  ['a code, whatever the text says', new ApiError(409, 'x', { code: 'ISSUE_NOT_EDITABLE' }), errors.codes.ISSUE_NOT_EDITABLE],
  ['a known reason', new ApiError(400, 'You cannot vote on your own issue'), errors.reasons['You cannot vote on your own issue']],
  ['a known reason before the status', new ApiError(429, 'Please wait before posting another comment'), errors.reasons['Please wait before posting another comment']],
  ['a refused field', new ApiError(400, 'x', { fieldErrors: { Authorities: ['A maximum of 5'] } }), errors.fields.authorities],
  ['too many requests', new ApiError(429, ''), errors.tooManyRequests],
  ['an unknown reason', new ApiError(400, 'Something in English'), 'rezervă'],
  ['another error', new TypeError('bug'), 'rezervă'],
])('explains %s in Romanian', (_name, error, expected) => {
  expect(expected).toBeTruthy();
  expect(getErrorMessage(error, 'rezervă')).toBe(expected);
});

it.each<[string, { code?: string; status?: number }, string]>([
  ['a wrong password', { status: 400, code: 'invalid_credentials' }, Localization.auth.errors.invalidCredentials],
  ['an address that is not confirmed', { status: 400, code: 'email_not_confirmed' }, Localization.auth.errors.emailNotConfirmed],
  ['no connection', { status: 0 }, errors.noConnection],
  ['too many attempts', { status: 429, code: 'over_request_rate_limit' }, errors.tooManyRequests],
  ['a server that is down', { status: 503 }, errors.generic],
])('explains %s when signing in', (_name, error, expected) => {
  expect(expected).toBeTruthy();
  expect(getSignInErrorMessage(error)).toBe(expected);
});
