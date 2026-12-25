import { Platform } from 'react-native';

import { isBrowserSignInOpen } from '@/services/auth';
import { rewriteResetLink, rewriteWebLink } from '@/utils/rewrite-web-link';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string | null {
  const link = rewriteResetLink(path);
  // Android also hands over the end of a Google sign-in here, which has the address of a reset
  // link. The sign-in reads its code itself, so no screen may open and use it first.
  if (Platform.OS === 'android' && link !== path && isBrowserSignInOpen()) return null;
  return rewriteWebLink(link);
}
