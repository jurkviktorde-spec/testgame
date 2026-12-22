export const RAD = Math.PI / 180
export function km(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const h = Math.sin(((bLat - aLat) * RAD) / 2) ** 2 + Math.cos(aLat * RAD) * Math.cos(bLat * RAD) * Math.sin(((bLon - aLon) * RAD) / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}
/** Subsolar point (declination, longitude) for a moment in time, accurate to a fraction of a degree. */
export function sunPosition(ms: number): { lat: number; lon: number } {
  const d = ms / 86400000 - 10957.5 // days since J2000
  const g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / RAD
  const gmst = (18.697374558 + 24.06570982441908 * d) * 15
  let lon = (ra - gmst) % 360
  if (lon > 180) lon -= 360
  if (lon < -180) lon += 360
  return { lat: Math.asin(Math.sin(e) * Math.sin(L)) / RAD, lon }
}
