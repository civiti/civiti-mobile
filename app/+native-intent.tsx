import { Platform } from 'react-native';

import { rewriteResetLink, rewriteWebLink } from '@/utils/rewrite-web-link';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  // Android also hands over the end of a Google sign-in here, which has the same address.
  return rewriteWebLink(Platform.OS === 'ios' ? rewriteResetLink(path) : path);
}
