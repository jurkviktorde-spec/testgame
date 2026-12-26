import { busy, GDP_H, HAVE, LAND, PER, SEC, SECS } from './data'
import type { LabState, Sec } from './types'

const C = LAND.length, S = SECS.length, HOUR = 3600000, AT = Object.fromEntries(SECS.map((s, i) => [s, i])) as Record<Sec, number>
/** Something that has gone wrong and takes a part of life with it. */
export interface Cause { i: string; nm: string; k: 'inc' | 'off' | 'brk' | 'vir' | 'op'; net?: ArrayLike<number> /* share of people without the internet, by country */; dev?: ArrayLike<number> /* share of broken devices, country × 5 kinds */; app?: Record<string, ArrayLike<number>> /* share of failed requests of a site, by country */; sec?: { s: number; cc: ArrayLike<number> } /* a blow at one sector */; spare?: boolean }
export interface Part { i: string; l: number; how: 'net' | 'dev' | 'app' | 'op' | Sec }
/** Everything that stops one sector of one country. Sectors that others lean on come first. */
const ORDER: Sec[] = ['power', 'bank', 'pay', 'shop', 'taxi', 'air', 'rail', 'hosp', 'sos', 'fuel', 'office', 'gov']
export function partsOf(c: number, s: Sec, causes: Cause[], net: number, loss: ArrayLike<number>, deep: (c: number, s: number) => Part[]): Part[] {
  const d = SEC[s], out: Part[] = [], k = AT[s]
  for (const x of causes) {
    const kind = x.spare && s === 'hosp' ? 0.08 : 1
    if (x.net && x.net[c] > 0.0005) out.push({ i: x.i, l: d.net * x.net[c] * net * kind, how: 'net' })
    if (x.dev) { let l = 0; for (let q = 0; q < 5; q++) l = l + (1 - l) * d.dev[q] * Math.min(1, 1.6 * x.dev[c * 5 + q]); if (l > 0.0002) out.push({ i: x.i, l: l * kind, how: 'dev' }) }
    if (x.app) { let l = 0; for (const [a, w] of d.app) l += w * (x.app[a]?.[c] ?? 0); if (l > 0.0005) out.push({ i: x.i, l: Math.min(0.9, l), how: 'app' }) }
    if (x.sec?.s === k && x.sec.cc[c] > 0.0005) out.push({ i: x.i, l: x.sec.cc[c], how: 'op' })
  }
  for (const [q, w] of d.link) { const l = loss[c * S + AT[q]] * w; if (l < 0.002) continue; const from = deep(c, AT[q]), all = from.reduce((a, x) => a + x.l, 0); for (const f of from) out.push({ i: f.i, l: (l * f.l) / Math.max(1e-9, all), how: q }) }
  return out
}
export class Life {
  /** Share of a sector that stands still, and the money lost in an hour: country × sector. */ loss = new Float32Array(C * S); usd = new Float32Array(C * S); part = new Float32Array(C) /* $ an hour by country */; sec = new Float64Array(S); now = 0
  /** Lost money of every cause: an hour, by sector, by country. */ who = new Map<string, { usd: number; sec: number[]; cc: Map<number, number> }>(); causes: Cause[] = []; private net = new Float64Array(C)
  constructor(private s: LabState) {}
  /** The state of all sectors at a moment. `dt` 0 only looks and changes nothing. */
  step(causes: Cause[], t: number, dt: number, hour: (c: number, t: number) => number, rest: (c: number, t: number) => boolean) {
    this.causes = causes; this.loss.fill(0); this.usd.fill(0); this.part.fill(0); this.sec.fill(0); this.who.clear(); this.now = 0; const h = dt / HOUR, got: Part[][] = Array(S), nets = causes.filter(x => x.net)
    for (let c = 0; c < C; c++) {
      let sum = 0; for (const x of nets) sum += x.net![c]; const net = (this.net[c] = sum > 0.97 ? 0.97 / sum : 1), cc = LAND[c].cc; let dry = this.s.dry[cc]; const calm = sum < 0.0005 && !causes.some(x => (x.dev && (x.dev[c * 5] || x.dev[c * 5 + 1] || x.dev[c * 5 + 2] || x.dev[c * 5 + 3] || x.dev[c * 5 + 4])) || (x.sec && x.sec.cc[c]) || (x.app && Object.values(x.app).some(a => a[c] > 0)))
      if (calm) { if (dry && h) { let left = 0; for (let k = 0; k < S; k++) left += dry[k] = Math.max(0, dry[k] - h / (2 * SEC[SECS[k]].hours)); if (!left) delete this.s.dry[cc] } continue }
      const hr = hour(c, t), off = rest(c, t); for (const s of ORDER) {
        const k = AT[s], d = SEC[s], p = (got[k] = partsOf(c, s, causes, net, this.loss, (_, q) => got[q] ?? [])); let l = 1, all = 0; for (const x of p) { l *= 1 - Math.min(0.98, x.l); all += x.l } l = 1 - l; if (l < 0.0005 && !dry?.[k]) continue
        const used = dry?.[k] ?? 0, eff = l * (1 - d.cover * (1 - used)); if (h) { const next = Math.min(1, Math.max(0, used + (l > 0.02 ? (h / d.hours) * Math.min(1, 0.25 + l) : -h / (2 * d.hours)))); if (next || dry) { dry ??= this.s.dry[cc] = Array(S).fill(0); dry[k] = next } }
        const b = busy(d.work, hr, off), money = GDP_H[c] * d.share * eff * b, j = c * S + k; this.loss[j] = eff; this.usd[j] = money; this.part[c] += money; this.sec[k] += money; this.now += money; if (h) this.s.tot[k] += PER[c][k] * eff * b * h
        for (const x of p) { let w = this.who.get(x.i); if (!w) this.who.set(x.i, (w = { usd: 0, sec: Array(S).fill(0), cc: new Map() })); const m = (money * x.l) / Math.max(1e-9, all); w.usd += m; w.sec[k] += m; w.cc.set(c, (w.cc.get(c) ?? 0) + m) }
      }
    }
    if (h) this.s.usd += this.now * h
  }
  /** Why a sector of a country is in trouble. */
  why(c: number, s: Sec): Part[] { const memo = new Map<number, Part[]>(), get = (q: number): Part[] => { let p = memo.get(q); if (!p) { p = partsOf(c, SECS[q], this.causes, this.net[c] || 1, this.loss, (_, x) => get(x)); memo.set(q, p) } return p }; return get(AT[s]).sort((a, b) => b.l - a.l) }
  units(k: number, c = -1) { let n = 0; if (c >= 0) return PER[c][k] * this.loss[c * S + k]; for (let q = 0; q < C; q++) n += PER[q][k] * this.loss[q * S + k]; return n }
  /** Share of the world that a sector still serves, weighted by what it usually does. */
  health(k: number) { let a = 0, b = 0; for (let c = 0; c < C; c++) { a += PER[c][k] * this.loss[c * S + k]; b += PER[c][k] } return 1 - a / b }
}
export const secAt = AT, devShare = (x: number, c: number, k: number) => x / Math.max(1, HAVE[c][k])
