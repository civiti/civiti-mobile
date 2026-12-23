import { rewriteWebLink } from '@/utils/rewrite-web-link';

describe('rewriteWebLink', () => {
  it.each([
    ['https://civiti.ro/issue/abc-123', '/issues/abc-123'],
    ['https://civiti.ro/issue/abc-123/', '/issues/abc-123'],
    ['https://civiti.ro/issue/abc-123?utm_source=email', '/issues/abc-123'],
    ['https://civiti.ro/issues/abc-123', '/issues/abc-123'],
    ['http://civiti.ro/issue/abc-123', '/issues/abc-123'],
    ['/issue/abc-123', '/issues/abc-123'],
  ])('opens the issue screen for %s', (link, route) => {
    expect(rewriteWebLink(link)).toBe(route);
  });

  it.each(['https://civiti.ro/', 'http://civiti.ro', 'https://civiti.ro/despre', 'https://civiti.ro/issue/abc/extra'])(
    'opens the home tab for %s',
    (link) => {
      expect(rewriteWebLink(link)).toBe('/');
    },
  );

  it.each([
    'civitimobile://auth/callback#access_token=a',
    'civitimobile://reset-password?code=1',
    '/achievements',
    'https://example.com/issue/abc',
    'http://[',
  ])('leaves %s alone', (link) => {
    expect(rewriteWebLink(link)).toBe(link);
  });
});
