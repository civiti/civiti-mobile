const EARTH_RADIUS_METERS = 6_371_000;

type Point = { latitude: number; longitude: number };

/** Distance in meters. The flat approximation is exact enough within a city. */
export function getDistanceMeters(a: Point, b: Point): number {
  const toRadians = Math.PI / 180;
  const x = (b.longitude - a.longitude) * toRadians * Math.cos(((a.latitude + b.latitude) / 2) * toRadians);
  const y = (b.latitude - a.latitude) * toRadians;
  return Math.hypot(x, y) * EARTH_RADIUS_METERS;
}
