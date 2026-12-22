import mask64 from '../data/seamask.json'
import { km, RAD } from './geo'

/** Home ports of cable ships (cable depots and maintenance bases known from public descriptions of maintenance agreements). */
export const PORTS: { name: string; lat: number; lon: number }[] = [
  { name: 'Брест', lat: 48.38, lon: -4.49 }, { name: 'Кале', lat: 50.97, lon: 1.85 }, { name: 'Портленд', lat: 50.57, lon: -2.44 }, { name: 'Ла-Сен-сюр-Мер', lat: 43.1, lon: 5.88 }, { name: 'Катания', lat: 37.5, lon: 15.09 },
  { name: 'Балтимор', lat: 39.27, lon: -76.58 }, { name: 'Виллемстад', lat: 12.11, lon: -68.93 }, { name: 'Виктория', lat: 48.43, lon: -123.37 }, { name: 'Гонолулу', lat: 21.31, lon: -157.87 },
  { name: 'Кейптаун', lat: -33.9, lon: 18.43 }, { name: 'Прая', lat: 14.92, lon: -23.51 }, { name: 'Момбаса', lat: -4.05, lon: 39.67 }, { name: 'Абу-Даби', lat: 24.52, lon: 54.38 }, { name: 'Салала', lat: 16.94, lon: 54.0 }, { name: 'Коломбо', lat: 6.95, lon: 79.84 },
  { name: 'Сингапур', lat: 1.26, lon: 103.8 }, { name: 'Батам', lat: 1.1, lon: 104.0 }, { name: 'Шанхай', lat: 31.23, lon: 121.5 }, { name: 'Йокогама', lat: 35.45, lon: 139.65 }, { name: 'Китакюсю', lat: 33.9, lon: 130.9 }, { name: 'Кодже', lat: 34.88, lon: 128.7 },
  { name: 'Нумеа', lat: -22.27, lon: 166.43 }, { name: 'Окленд', lat: -36.84, lon: 174.77 }, { name: 'Рио-де-Жанейро', lat: -22.9, lon: -43.18 }, { name: 'Вальпараисо', lat: -33.03, lon: -71.62 },
]
const W = 720, H = 360
let wet: Uint8Array | null = null
function water() {
  if (wet) return wet
  const bin = atob(mask64 as string); wet = new Uint8Array(W * H)
  for (let i = 0; i < W * H; i++) wet[i] = (bin.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1
  return wet
}
const wrap = (x: number) => ((x % W) + W) % W
const cell = (lat: number, lon: number) => Math.min(H - 1, Math.max(0, Math.floor((90 - lat) * 2))) * W + wrap(Math.floor((lon + 180) * 2))
const cLat = (i: number) => 90 - (Math.floor(i / W) + 0.5) / 2, cLon = (i: number) => ((i % W) + 0.5) / 2 - 180
export const isWater = (lat: number, lon: number) => water()[cell(lat, lon)] === 1
/** Nearest water cell to a point (ports and landing points lie on the shore). */
function snap(lat: number, lon: number): number {
  const w = water(), c = cell(lat, lon); if (w[c]) return c
  const y = Math.floor(c / W), x = c % W; let best = -1, bd = 1e9
  for (let r = 1; r < 24 && best < 0; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dy), Math.abs(dx)) !== r) continue; const yy = y + dy; if (yy < 0 || yy >= H) continue
    const i = yy * W + wrap(x + dx); if (!w[i]) continue; const d = km(lat, lon, cLat(i), cLon(i)); if (d < bd) { bd = d; best = i }
  }
  return best < 0 ? c : best
}
const G = new Float32Array(W * H), F = new Int32Array(W * H), stamp = new Uint32Array(W * H), done = new Uint32Array(W * H); let run = 0
/** Shortest way over water: A* on a half-degree grid, then straightened. Returns [lat, lon, ...] with continuous longitudes, or null. */
export function seaPath(aLat: number, aLon: number, bLat: number, bLon: number): { p: number[]; km: number } | null {
  const w = water(), s = snap(aLat, aLon), t = snap(bLat, bLon), tLat = cLat(t), tLon = cLon(t); run++
  const hi: number[] = [], hv: number[] = []
  const push = (i: number, v: number) => { let p = hi.length; hi.push(i); hv.push(v); while (p) { const q = (p - 1) >> 1; if (hv[q] <= v) break; hi[p] = hi[q]; hv[p] = hv[q]; p = q } hi[p] = i; hv[p] = v }
  G[s] = 0; F[s] = -1; stamp[s] = run; push(s, 0); let found = s === t
  while (hi.length && !found) {
    const c = hi[0], li = hi.pop()!, lv = hv.pop()!
    if (hi.length) { let p = 0; for (;;) { let k = 2 * p + 1; if (k >= hi.length) break; if (k + 1 < hi.length && hv[k + 1] < hv[k]) k++; if (hv[k] >= lv) break; hi[p] = hi[k]; hv[p] = hv[k]; p = k } hi[p] = li; hv[p] = lv }
    if (done[c] === run) continue; done[c] = run; if (c === t) { found = true; break }
    const y = Math.floor(c / W), x = c % W, la = cLat(c)
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue; const yy = y + dy; if (yy < 8 || yy > H - 30) continue; const m = yy * W + wrap(x + dx); if (!w[m] || done[m] === run) continue
      const g = G[c] + 55.6 * Math.hypot(dy, dx * Math.cos((la + cLat(m)) * 0.5 * RAD))
      if (stamp[m] !== run || g < G[m]) { stamp[m] = run; G[m] = g; F[m] = c; push(m, g + km(cLat(m), cLon(m), tLat, tLon)) }
    }
  }
  if (!found) return null
  const pts: [number, number][] = []; for (let c = t; c !== -1; c = F[c]) pts.push([cLat(c), cLon(c)]); pts.reverse(); pts[0] = [aLat, aLon]; pts[pts.length - 1] = [bLat, bLon]
  for (let i = 1; i < pts.length; i++) { while (pts[i][1] - pts[i - 1][1] > 180) pts[i][1] -= 360; while (pts[i][1] - pts[i - 1][1] < -180) pts[i][1] += 360 }
  const clear = (a: [number, number], b: [number, number]) => { const n = Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) * 4); for (let k = 1; k < n; k++) if (!w[cell(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)]) return false; return true }
  const out = [pts[0]]; let i = 0
  while (i < pts.length - 1) { let j = Math.min(pts.length - 1, i + 60); while (j > i + 1 && !clear(pts[i], pts[j])) j--; out.push(pts[j]); i = j }
  let len = 0; for (let k = 1; k < out.length; k++) len += km(out[k - 1][0], out[k - 1][1], out[k][0], out[k][1])
  return { p: out.flatMap(q => [+q[0].toFixed(2), +q[1].toFixed(2)]), km: Math.round(len) }
}
const cache = new Map<string, { port: string; p: number[]; km: number }>()
/** Way of the nearest cable ship to a point at sea. */
export function shipTo(key: string, lat: number, lon: number): { port: string; p: number[]; km: number } {
  const hit = cache.get(key); if (hit) return hit
  const order = PORTS.map(p => ({ p, d: km(p.lat, p.lon, lat, lon) })).sort((a, b) => a.d - b.d).slice(0, 3); let best: { port: string; p: number[]; km: number } | null = null
  for (const { p, d } of order) { if (best && best.km <= d) break; const r = seaPath(p.lat, p.lon, lat, lon); if (r && (!best || r.km < best.km)) best = { port: p.name, ...r } }
  best ??= { port: order[0].p.name, p: [order[0].p.lat, order[0].p.lon, lat, lon], km: Math.round(order[0].d) }
  if (cache.size > 1500) cache.clear(); cache.set(key, best); return best
}
