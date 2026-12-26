const WEB_ORIGIN = 'https://civiti.ro';
const WEB_HOST = 'civiti.ro';
const RESET_LINK = /^civitimobile:\/\/auth\/callback(?=[/?#]|$)/;
const ISSUE_PATH = /^\/issues?\/([^/]+)\/?$/;

/**
 * Turns a civiti.ro link into the matching app route. The site uses /issue/{id}
 * and the app /issues/{id}. Links the app has no screen for open the home tab;
 * the app's own scheme is left alone.
 */
export function rewriteWebLink(link: string): string {
  let url: URL;
  try {
    url = new URL(link, WEB_ORIGIN);
  } catch {
    return link;
  }
  // iOS also hands over http:// links, which people get by typing no scheme.
  if (url.host !== WEB_HOST || !/^https?:$/.test(url.protocol)) return link;

  const issue = ISSUE_PATH.exec(url.pathname);
  if (issue) return `/issues/${issue[1]}`;

  return /^https?:/i.test(link) ? '/' : link;
}

/**
 * Turns the link from a password reset email into the screen for a new password. Without a code,
 * as when the link expired, that screen offers a new link.
 */
export function rewriteResetLink(link: string): string {
  if (!RESET_LINK.test(link)) return link;
  const code = /[?&]code=([^&#]+)/.exec(link)?.[1];
  return code ? `/reset-password?code=${code}` : '/reset-password';
}
