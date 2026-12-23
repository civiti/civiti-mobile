import { rewriteWebLink } from '@/utils/rewrite-web-link';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return rewriteWebLink(path);
}
