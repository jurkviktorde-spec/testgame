import table from '../data/zones.json'
/** Local time at any place, with daylight saving, from the time zones that are built into the phone. */
type Place = [name: string, lat: number, lon: number]
const Z = table as unknown as Record<string, [string] | Place[]>, clocks = new Map<string, Intl.DateTimeFormat | null>()
export function zoneOf(cc: string, lat: number, lon: number): string {
  const l = Z[cc]; if (!l) return ''; if (typeof l[0] === 'string') return l[0]
  let best = '', d = Infinity; for (const [n, a, b] of l as Place[]) { const x = (a - lat) ** 2 + ((((b - lon + 540) % 360) - 180) * Math.cos((lat * Math.PI) / 180)) ** 2; if (x < d) { d = x; best = n } } return best
}
/** "14:05" at a place; at sea, where there are no countries, the time follows the longitude. */
export function placeTime(t: number, cc: string, lat: number, lon: number): string {
  const z = zoneOf(cc, lat, lon); let f = clocks.get(z)
  if (z && f === undefined) { try { f = new Intl.DateTimeFormat('ru-RU', { timeZone: z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) } catch { f = null } clocks.set(z, f) }
  if (z && f) return f.format(t)
  const d = new Date(t + Math.round(lon / 15) * 3600000); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}
