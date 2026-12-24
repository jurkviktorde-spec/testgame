import type { FonState } from './types'

/** All moments inside the state move together with the clock, see sim/clock.ts. */
export function shiftFon(s: FonState, d: number) {
  s.t += d; s.at += d; s.nextC += d; for (const m of s.mods) { m.from += d; m.at += d; if (m.end) m.end += d; if (m.hw) { m.hw.when += d; if (m.hw.seen) m.hw.seen += d; if (m.hw.fix) m.hw.fix += d } }
  for (const u of s.upds) { u.from += d; u.at += d; u.next += d; u.sec += d; if (u.out) u.out += d; if (u.off) u.off += d; if (u.push) u.push += d; if (u.patch) u.patch += d; for (const c in u.roll) u.roll[c].at += d; for (const b of u.bugs) { b.when += d; b.at += d; if (b.seen) b.seen += d } }
  for (const l of s.lands) { l.at += d; if (l.promo) l.promo.till += d; for (const k in l.cfg) l.cfg[k].at += d }
  for (const c of [...s.crises, ...s.plan, ...s.past]) { c.at += d; if (c.start) c.start += d; if (c.end) c.end += d }
  for (const r of s.rivals) { r.next += d; if (r.hot) r.hot += d; if (r.bad) r.bad += d } for (const q of [s.h5, s.h1, s.hd, s.cut, s.ev, s.rev, ...Object.values(s.curve)]) for (const x of q) x.t += d
}
