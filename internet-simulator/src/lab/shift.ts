import { shiftAtk } from '../sim/clock'
import { shiftHist } from './hist'
import type { LabState, Strain } from './types'

const strain = (s: Strain, d: number) => { for (const k of ['at', 't', 'found', 'sig', 'patch', 'down', 'fired', 'hush', 'kill', 'low', 'peakAt', 'end'] as const) if (s[k]) s[k] += d; for (const k in s.help) s.help[k as 'cure']! += d; for (const e of s.ev) e.t += d; shiftHist(s.h, d) }
/** All moments inside the state move together with the clock, see sim/clock.ts. */
export function shiftLab(s: LabState, d: number) {
  s.t += d; s.since += d; s.nextN += d; for (const x of [...s.list, ...s.past]) strain(x, d); for (const o of s.ops) { o.at += d; if (o.end) o.end += d; shiftAtk(o.atk, d); for (const l of o.log) l.t += d } for (const b of s.bill) { b.a += d; if (b.b) b.b += d } shiftHist(s.h, d)
}
