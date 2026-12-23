const WEB_ORIGIN = 'https://civiti.ro';
const WEB_HOST = 'civiti.ro';
const ISSUE_PATH = /^\/issues?\/([^/]+)\/?$/;

/**
 * Turns a civiti.ro link into the matching app route. The site uses /issue/{id}
 * and the app /issues/{id}. Links the app has no screen for open the home tab;
 * the app's own scheme, such as sign-in callbacks, is left alone.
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
