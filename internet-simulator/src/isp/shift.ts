import type { IspState } from './types'

/** All moments inside the state move together with the clock, see clock.ts. */
export function shiftIsp(s: IspState, d: number) {
  s.t += d; for (const cc in s.mk) { const m = s.mk[cc]; m.at += d; for (const r of [...m.mob, ...m.fix]) { r.next += d; if (r.promo) r.promo += d; if (r.bad) r.bad += d } }
  for (const b of s.brands) { b.at += d; for (const l of b.lands) { l.at += d; l.nextF += d; l.nextC += d; if (l.promo) l.promo.till += d; for (const x of l.st) { x.at += d; x.from += d; if (x.till) x.till += d } for (const z of l.zn) { z.at += d; z.from += d } for (const t of l.tar) { t.at += d; if (t.hike) t.hike.at += d } for (const f of [...l.faults, ...l.plan]) { f.at += d; if (f.start) f.start += d } for (const p of l.past) { p.at += d; p.end += d } for (const c of l.crowds) { c.from += d; c.to += d } for (const q of [l.h5, l.h1, l.hd, l.cut, l.ev]) for (const x of q) x.t += d } }
}
