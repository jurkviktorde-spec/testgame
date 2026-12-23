import type { World } from '../sim/world'
export interface Mark { lat: number; lon: number; nodes: number[]; type: number; size: number; name: string }
export const TYPE_NO: Record<string, number> = { cloud: 0, dc: 1, ix: 2, cdn: 3, dns: 4, net: 5, land: 6, sat: 6, mine: 7 }
/** Cluster radii in degrees, one set of marks per zoom level; level 0 shows every node by itself. */
export const LEVELS = [0, 0.4, 0.9, 1.9, 3.8, 7]
/** Own objects are grouped only with each other, so that they never disappear among the others. */
export function buildLevel(w: World, level: number, show: (i: number) => boolean): Mark[] { return [...group(w, level, i => !w.nodes[i].mine && show(i)), ...group(w, level, i => !!w.nodes[i].mine && show(i))] }
function group(w: World, level: number, show: (i: number) => boolean): Mark[] {
  const R = LEVELS[level], weight = (i: number) => { const n = w.nodes[i]; return n.srv ** 0.5 * (n.t === 'land' ? 0.05 : n.t === 'cdn' || n.t === 'dns' ? 0.6 : 1) + (n.t === 'ix' ? 60 * (n.tb ?? 0) ** 0.5 : 0) + (n.custom ? 400 : 0) }
  const list = w.nodes.map((_, i) => i).filter(i => w.nodes[i].t !== 'sat' && show(i)).sort((a, b) => weight(b) - weight(a)), out: Mark[] = [], grid = new Map<string, Mark[]>()
  for (const i of list) {
    const n = w.nodes[i], type = TYPE_NO[n.mine ? 'mine' : n.t], one = n.mine ? 14 : Math.min(15, 8.5 + Math.log10(Math.max(10, n.srv)) * 1.35), k = 1 / Math.max(0.2, Math.cos(n.lat / 57.3))
    if (!R) { out.push({ lat: n.lat + n.dy * 1.4, lon: n.lon + n.dx * k * 1.4, nodes: [i], type, size: one, name: n.city }); continue }
    const gx = Math.floor(n.lon / R / 3), gy = Math.floor(n.lat / R); let hit: Mark | null = null, bd = R
    for (let y = gy - 1; y <= gy + 1; y++) for (let x = gx - 2; x <= gx + 2; x++) for (const m of grid.get(`${x},${y}`) ?? []) { const d = Math.hypot(m.lat - n.lat, (m.lon - n.lon) / k); if (d < bd) { bd = d; hit = m } }
    if (hit) hit.nodes.push(i); else { const m: Mark = { lat: n.lat, lon: n.lon, nodes: [i], type, size: one, name: n.city }; out.push(m); const key = `${gx},${gy}`; (grid.get(key) ?? grid.set(key, []).get(key)!).push(m) }
  }
  for (const m of out) if (m.nodes.length > 1) m.size = Math.min(29, 16 + 3 * Math.log2(m.nodes.length))
  return out
}
