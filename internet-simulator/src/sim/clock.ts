import { shiftLab } from '../lab/shift'
import type { Metrics } from './metrics'
import type { GameState } from './types'

/**
 * The world lives by the clock of the device (UTC ms). That clock can be turned by hand, so it is compared with the clock that counts
 * from the start of the phone and cannot be turned. `skew` is everything the clock was turned by since the first launch.
 * The same rules are in Clock.kt: Android also applies them when the game is closed.
 */
export interface Anchor { wall: number; mono: number; boot: number; skew: number }
export interface Moment { now: number; skew: number }
/** Differences up to this size are ordinary corrections by the network. */
export const TURN_MS = 5000
export function readClock(a: Anchor | null, wall: number, mono: number, boot: number): Anchor {
  if (!a) return { wall, mono, boot, skew: 0 }
  if (a.boot === boot && mono >= a.mono) { const d = wall - (a.wall + mono - a.mono); return { wall, mono, boot, skew: Math.abs(d) > TURN_MS ? a.skew + d : a.skew } }
  // after a restart the counter begins anew; only a clock that went back is certainly wrong: at least the time since the start has passed
  const least = a.wall + mono; return { wall, mono, boot, skew: wall < least - TURN_MS ? a.skew + wall - least : a.skew }
}

const DAY = 86400000
/** Moves everything that has already happened and everything that is planned by `d`, so that all distances in time stay as they are. */
export function shiftWorld(s: GameState, m: Metrics | null, d: number) {
  if (!d) return; d = Math.round(d); const mv = (t: number) => (t > 0 && t < Infinity ? t + d : t), days = Math.round(d / DAY)
  s.time += d; s.nextAt = mv(s.nextAt ?? Infinity); s.nextAtk = mv(s.nextAtk ?? Infinity); s.planEnd = mv(s.planEnd); s.savedAt = mv(s.savedAt)
  const log = (l: { t: number }[]) => { for (const x of l) x.t += d }
  for (const i of s.incidents) { i.at += d; i.start = mv(i.start); i.by = mv(i.by); if (i.endAt) i.endAt += d; log(i.log); if (i.atk) shiftAtk(i.atk, d) }
  for (const p of s.queue) p.at += d
  for (const j of s.jobs) { j.at += d; j.end += d }
  for (const k in s.offs) { const o = s.offs[k]; o.at += d; if (o.up) { o.up.a += d; o.up.b += d } }
  for (const k in s.breaks) { const b = s.breaks[k]; b.at += d; if (b.up) { b.up.a += d; b.up.b += d } }
  for (const e of s.journal) { e.a += d; if (e.b) e.b += d; for (let k = 0; k < e.h.length; k += 2) e.h[k] += d }
  for (const id in s.old) { const o = s.old[id]; if (days) o.days = Object.fromEntries(Object.entries(o.days).map(([k, v]) => [+k + days, v])) }
  for (const h of s.history) { h.at += d; h.end += d; log(h.log); if (h.atk) shiftAtk(h.atk, d) }
  const st = s.stats; st.since += d; st.lastBad += d; if (st.biggest) st.biggest.at += d; for (const x of st.days) x.d += days
  for (const x of s.custom.sats) x.at += d
  for (const id in s.ach) s.ach[id] += d
  if (s.scenario) s.scenario.from += d
  if (s.talk) { const q = s.talk; log(q.press); log(q.feed); for (const p of q.feed) for (const r of p.re) r.t += d; q.next = mv(q.next); for (const x of q.vows) { x.at += d; x.until += d } for (const k in q.said) shiftAll(q.said[k], d); for (const k in q.arc) q.arc[k].next = mv(q.arc[k].next); q.rec.at = mv(q.rec.at); q.calmAt = mv(q.calmAt) }
  if (s.traced) shiftAll(s.traced, d)
  if (s.lab) shiftLab(s.lab, d)
  m?.shift(d)
}
const shiftAll = (o: Partial<Record<string, number>>, d: number) => { for (const k in o) o[k]! += d }
export function shiftAtk(a: { acts: Partial<Record<string, number>>; own?: { more?: number; swap?: number; leave?: number } }, d: number) { shiftAll(a.acts, d); if (a.own) for (const k of ['more', 'swap', 'leave'] as const) if (a.own[k]) a.own[k]! += d } // the spreading is counted from the beginning of the attack
