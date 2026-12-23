import { BrandColors, Colors } from '../theme';

/** Contrast of two hex colours, as WCAG 2 defines it. */
function getContrast(a: string, b: string): number {
  const [dark, light] = [a, b]
    .map((hex) => {
      const [red, green, blue] = [1, 3, 5]
        .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
        .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    })
    .sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

it.each(['light', 'dark'] as const)('errors can be read on every %s background', (scheme) => {
  const { error, background, surface, errorMuted } = Colors[scheme];
  for (const behind of [background, surface, errorMuted]) {
    expect(getContrast(error, behind)).toBeGreaterThanOrEqual(4.5);
  }
});

it('a button that deletes something can be read', () => {
  expect(getContrast(BrandColors.white, Colors.light.error)).toBeGreaterThanOrEqual(4.5);
  expect(getContrast(BrandColors.oxfordBlue, Colors.dark.error)).toBeGreaterThanOrEqual(4.5);
});
