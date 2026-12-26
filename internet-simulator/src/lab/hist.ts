import type { Hist } from './types'

const S = 1000, M = 60 * S, H = 60 * M, STEPS: [number, number][] = [[15 * S, 140], [2 * M, 180], [15 * M, 200], [2 * H, 360], [24 * H, 400]]
export const newHist = (): Hist => ({ a: STEPS.map(([s, n]) => [s, n, []]) })
const short = (v: number) => (Math.abs(v) < 1e-9 ? 0 : +v.toPrecision(5))
export function push(h: Hist, t: number, row: number[]) { let r: number[] | null = null; for (const [step, len, l] of h.a) { const last = l[l.length - 1]; if (last && t - last[0] < step) continue; l.push((r ??= [Math.round(t), ...row.map(short)])); if (l.length > len) l.splice(0, l.length - len) } }
/** One column between two moments, from the finest records that reach far enough back. */
export function read(h: Hist, k: number, from: number, to: number): { t: number; v: number }[] {
  let best = h.a.findIndex(([step, , l]) => l.length > 1 && l[0][0] <= from + step * 2 && (to - from) / step < 460); if (best < 0) { best = h.a.length - 1; while (best > 0 && h.a[best][2].length < 40) { const a = h.a[best][2], b = h.a[best - 1][2]; if (a.length > 1 && b.length && b[0][0] > a[0][0] + h.a[best][0] * 2) break; best-- } }
  const out = h.a[best][2].filter(r => r[0] >= from && r[0] <= to).map(r => ({ t: r[0], v: r[k + 1] ?? 0 })); const end = h.a[0][2].at(-1); if (end && out.length && end[0] > out[out.length - 1].t && end[0] <= to) out.push({ t: end[0], v: end[k + 1] ?? 0 }); return out
}
export const shiftHist = (h: Hist, d: number) => { const seen = new Set<number[]>(); for (const x of h.a) for (const r of x[2]) if (!seen.has(r)) { seen.add(r); r[0] += d } }
/** Rows are shared between the steps in memory, but not after they were read from a file. */
export const at = (h: Hist, k: number, t: number) => { let v = 0; for (const [, , l] of [...h.a].reverse()) for (const r of l) if (r[0] <= t) v = Math.max(v, r[k + 1] ?? 0); return v }
