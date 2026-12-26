import { hash01 } from '../sim/rng'
import { ACT, busy, DEV, FORM, HAVE, HIDE_K, HIDE_V, IX, LAND, REG, RICH, TRICK, WAVE, WAY } from './data'
import { newHist, push } from './hist'
import type { Act, Build, Help, Strain, Way } from './types'

export const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR
const K = [0, 1, 2, 3, 4], C = LAND.length
/** What the outbreak takes from the world around it. */
export interface Around { off: ArrayLike<number> /* share of people without the internet, by country */; hour: (c: number, t: number) => number; rest: (c: number, t: number) => boolean }
export const CALM: Around = { off: new Float64Array(C), hour: (c, t) => { let o = 0; for (const [x, w] of LAND[c].tz) o += x * w; return (((t / HOUR + o) % 24) + 24) % 24 }, rest: (c, t) => { const d = (Math.floor(t / DAY + (LAND[c].tz[0]?.[0] ?? 0) / 24) + 4) % 7; return d === 0 || d === 6 } }
/** Share of devices with an antivirus or something like it. */
const GUARD = [0.5, 0.86, 0.92, 0.06, 0.62], CLEAN = [4, 38, 420, 5, 95], LOCAL: Record<string, number> = { lock: 1, wipe: 1, off: 1 }
const soft = (t: number, from: number, tau: number) => (from && t > from ? 1 - Math.exp(-(t - from) / tau) : 0), N = C * 5
/** Things that follow from the build alone, so that nothing has to be worked out again and again. */
interface Run { key: string; noise: number; act: number[]; hard: number; out: number[]; fix: number; use: Uint8Array; reach: Float64Array[] /* by way: devices it can reach, country × kind */ }
const RUNS = new WeakMap<Strain, Run>()
const old = (w: Way, c: number) => (WAY[w].man ? 1.12 - 0.24 * RICH[c] : 0.55 + 0.85 * (1 - RICH[c]))
export function run(s: Strain): Run {
  const b = s.b, key = `${s.ver}|${b.hide}|${b.ways}|${b.acts}|${b.regs}|${b.aims}|${b.tricks}|${b.form}`, had = RUNS.get(s); if (had?.key === key) return had
  const w = b.ways.map(x => WAY[x].noise), hot = b.acts.reduce((a, x) => a + ACT[x].noise, 0), k = FORM[b.form].noise * HIDE_K[b.hide] * b.tricks.reduce((a, x) => a * TRICK[x].noise, 1), quiet = 0.35 * Math.max(0, ...w) + 0.15 * w.reduce((a, x) => a + x, 0)
  const use = Uint8Array.from(LAND, (_, c) => (!b.regs.length || b.regs.includes(REG[c]) ? 1 : 0)), reach = b.ways.map(x => { const l = new Float64Array(N); for (let c = 0; c < C; c++) if (use[c]) for (const q of b.aims) l[c * 5 + q] = HAVE[c][q] * WAY[x].open * WAY[x].aff[q] * old(x, c); return l })
  const r: Run = { key, noise: k, act: [quiet + 0.05, quiet + hot], hard: b.tricks.reduce((a, x) => a + TRICK[x].hard, 0) + (b.form === 'ghost' ? 0.4 : b.form === 'file' ? 0.3 : 0), out: K.map(i => 1 - b.acts.reduce((a, x) => a * (1 - ACT[x].out[i]), 1)), fix: Math.max(0.2, ...b.acts.map(x => ACT[x].fix)), use, reach }
  RUNS.set(s, r); return r
}
export const isOn = (s: Strain, a: Act, t = s.t) => s.b.acts.includes(a) && !!s.fired && t >= s.fired && (!s.down || t < s.down || !!LOCAL[a])
export function newStrain(b: Build, i: string, t: number, by: number, r: number): Strain {
  const s: Strain = { i, b, ver: 1, at: t, by, r, t, I: Array(N).fill(0), P: Array(N).fill(0), D: Array(N).fill(0), C: Array(C).fill(0), ways: {}, cum: 0, dev: [0, 0, 0, 0, 0], sus: 0, found: 0, sig: 0, patch: 0, down: 0, tests: 0, fired: b.fire.k === 'now' ? t : b.fire.k === 'after' ? t + b.fire.h * HOUR : 0, hush: 0, kill: 0, help: {}, low: 0, peak: 0, peakAt: t, usd: 0, loot: 0, recs: 0, next: 0, hits: 0, end: 0, ev: [], said: [], h: newHist() }
  sow(s, b.start, WAVE[b.wave].v); return s
}
/** The first devices, or a fresh wave in the chosen countries. */
export function sow(s: Strain, ccs: string[], n: number) {
  const l = ccs.map(cc => IX.get(cc) ?? -1).filter(c => c >= 0 && run(s).use[c]), v = l.map(c => vuln(s, c, s.t)), sum = v.map(x => x.reduce((a, b) => a + b, 0)), all = sum.reduce((a, b) => a + b, 0); if (!all) return 0; let done = 0
  l.forEach((c, j) => { if (!sum[j]) return; const part = (n * sum[j]) / all; for (const k of K) { const x = Math.min((part * v[j][k]) / sum[j], Math.max(0, v[j][k] * 0.5 - s.I[c * 5 + k])); s.I[c * 5 + k] += x; s.C[c] += x; s.dev[k] += x; done += x } }); s.cum += done; const w = s.b.ways[0]; if (w) s.ways[w] = (s.ways[w] ?? 0) + done; return done
}
/** How far a way is closed for one kind of device, 0..1. */
export function shut(s: Strain, w: Way, k: number, t: number) { const d = WAY[w], from = w === 'hole' || w === 'pass' || w === 'near' ? s.patch : s.found ? s.found + 4 * HOUR : 0; return soft(t, from, d.shut[k] * DAY) }
/** Devices of a country that the virus is able to infect now, by kind. */
export function vuln(s: Strain, c: number, t: number): number[] { const R = run(s); return K.map(k => { let v = 0; s.b.ways.forEach((w, j) => (v += R.reach[j][c * 5 + k] * (1 - shut(s, w, k, t)))); return Math.min(v, HAVE[c][k] * 0.7) }) }
export function sums(s: Strain) { const by = [0, 0, 0, 0, 0]; let i = 0, d = 0, p = 0; for (let x = 0; x < N; x++) { i += s.I[x]; d += s.D[x]; p += s.P[x]; by[x % 5] += s.I[x] + s.D[x] } return { i, d, p, by } }
export const inLand = (s: Strain, c: number) => { let n = 0; for (let k = c * 5; k < c * 5 + 5; k++) n += s.I[k] + s.D[k]; return n }
/** Speed of a way for this virus, new infected an hour for one infected. */
export const speed = (s: Strain, w: Way) => WAY[w].rate * (WAY[w].man ? FORM[s.b.form].man : FORM[s.b.form].net) * HIDE_V[s.b.hide] * (s.b.tricks.includes('sleep') ? 0.67 : 1)
/** People become careful after the first warnings and forget them within weeks. */
export const care = (s: Strain, t: number) => { const from = s.help.warn ?? (s.found ? s.found + 3 * HOUR : 0); return (s.help.warn ? 0.72 : 0.5) * soft(t, from, 7 * HOUR) * (from && t > from ? Math.exp(-(t - from) / (14 * DAY)) : 1) }
/** Strength of the cure, 0..1. */
export const cureOf = (s: Strain, t: number) => (s.b.tricks.includes('morph') ? (s.help.cure ? 0.8 : 0.52) : 1) * Math.max(soft(t, s.sig, 6 * HOUR), 0.3 * s.tests)
export interface Told { t: number; k: 'found' | 'sig' | 'patch' | 'down' | 'fire' | 'n' | 'end'; n?: number }

/** One step of the outbreak. `dt` in ms, at most about twenty minutes while the virus grows quickly. */
export function step(s: Strain, dt: number, A: Around, tell: (x: Told) => void = () => {}): number {
  const t = s.t + dt, h = dt / HOUR, R = run(s), b = s.b, W = b.ways, form = FORM[b.form], quiet = !!s.hush, n = W.length, open = new Float64Array(n * 5), here = new Float64Array(n * C), VW = new Float64Array(n), V = new Float64Array(N); let I = 0
  for (let j = 0; j < n; j++) { const l = R.reach[j]; for (const k of K) open[j * 5 + k] = 1 - shut(s, W[j], k, t); for (let c = 0; c < C; c++) { let m = 0; for (let k = 0; k < 5; k++) { const x = l[c * 5 + k] * open[j * 5 + k]; m += x; V[c * 5 + k] += x } here[j * C + c] = m; VW[j] += m } }
  for (let x = 0; x < N; x++) I += s.I[x]
  const cf = care(s, t), rate = W.map(w => (quiet ? 0 : speed(s, w)) * (WAY[w].man ? 1 - cf : 1) * h), wave = [0.35, 0.7, 1, 1.6][b.wave], src = W.map(w => (quiet || s.kill ? 0 : WAY[w].src * wave * (WAY[w].man ? 1 - cf : 1) * h)), cure = cureOf(s, t), blind = b.tricks.includes('blind') ? 0.6 : 1, tough = (b.tricks.includes('root') ? 0.55 : 1) * blind * form.clean, warn = s.found || s.help.warn ? 1 : 0, gone = s.down && t > s.down ? 1 : 0, killed = s.kill ? 1 : 0
  const fired = !!s.fired && t >= s.fired, first = fired && s.fired > s.t, paid = b.acts.filter(a => !LOCAL[a]), local = b.acts.filter(a => LOCAL[a]), alive = fired && !gone ? paid : []
  const day = alive.reduce((a, x) => a + ACT[x].day, 0), loot = alive.reduce((a, x) => a + ACT[x].loot, 0), recs = alive.reduce((a, x) => a + ACT[x].recs, 0), once = K.map(k => (fired ? paid.reduce((a, x) => a + ACT[x].usd[k], 0) : 0)), hurt = K.map(k => Math.max(0, ...local.map(x => ACT[x].usd[k]))), ransom = fired && b.acts.includes('lock') ? ACT.lock.loot : 0
  const hand = [0.007, 0.012, 0.03, 0.0035, 0.012], base = 0.0007 + (b.form === 'ghost' ? 0.012 : 0) + gone * 0.03, toP = Math.max(warn * 0.6, cure, killed), learn = 1 - Math.exp(-h / 4), fall = 1 - Math.exp(-h / 1.5), hit = new Float64Array(5), sk = new Float64Array(5), flow = new Float64Array(n), man = W.map(w => (WAY[w].man ? (w === 'mail' ? 2 : 1) : 0)), some = src.some(x => x > 0)
  let fresh = 0, usd = 0
  for (let c = 0; c < C; c++) {
    const o = c * 5; let i0 = 0, all = 0, S = 0; for (let k = 0; k < 5; k++) { const x = s.I[o + k]; i0 += x; all += x + s.D[o + k] + s.P[o + k]; hit[k] = 0; const q = Math.max(0, V[o + k] - x - s.D[o + k] - s.P[o + k]); sk[k] = q; S += q } if (!all && !S) continue
    const ok = 1 - Math.min(1, A.off[c] ?? 0), rich = 0.35 + 0.65 * RICH[c], g = 0.55 + 0.45 * RICH[c]
    if (S > 0 && (I > 0 || some)) {
      const hour = A.hour(c, t), rest = A.rest(c, t), a1 = busy(1, hour, rest), a2 = busy(2, hour, rest)
      for (let j = 0; j < n; j++) { const v = here[j * C + c]; if (!v) continue; const d = WAY[W[j]], a = (man[j] === 2 ? a2 : man[j] ? a1 : 1) * (d.off ? 1 : ok), x = (rate[j] * ((1 - d.far) * i0 + (d.far * I * v) / VW[j]) + src[j] * v) * a; if (x <= 0) continue; const l = R.reach[j]; for (let k = 0; k < 5; k++) if (sk[k]) { const y = (x * l[o + k] * open[j * 5 + k] * sk[k]) / (v * V[o + k]); hit[k] += y; flow[j] += y } }
      if (!all && hit[0] + hit[1] + hit[2] + hit[3] + hit[4] < 0.004) continue
    }
    for (let k = 0; k < 5; k++) {
      const e = o + k; if (!sk[k] && !s.I[e] && !s.D[e]) continue
      const cov = GUARD[k] * g, x = hit[k] > sk[k] * 0.3 ? sk[k] * (1 - Math.exp(-hit[k] / Math.max(1e-9, sk[k]))) : hit[k]; let i = s.I[e] + x; s.C[c] += x; s.dev[k] += x; fresh += x; usd += x * once[k] * rich; if (first) usd += (i - x) * once[k] * rich
      if (cure) s.P[e] += Math.min(sk[k] - x, Math.max(0, V[e] * cov * cure * (blind < 1 ? 0.85 : 1) - s.P[e]) * learn)
      // cleaning: programs, people by hand, the lost centre, restarts
      const out = i * (1 - Math.exp(-(((cov * cure) / 11 + warn * hand[k] * g * 0.6 + base) * tough + killed * 1.1) * h)); i -= out; s.P[e] += out * toP; if (!killed) usd += out * CLEAN[k] * rich * 0.6
      if (fired && R.out[k]) { const m = Math.max(0, (i + s.D[e]) * R.out[k] - s.D[e]) * fall; i -= m; s.D[e] += m; usd += m * hurt[k] * rich; s.loot += ransom * m * rich }
      if (s.D[e]) { const m = s.D[e] * (1 - Math.exp(-(h / 24 / R.fix) * (0.6 + 0.6 * RICH[c]) * (k === 2 ? 1.6 : 1))); s.D[e] -= m; s.P[e] += m * (s.found ? 0.9 : 0.4) }
      s.I[e] = i
    }
  }
  const sum = flow.reduce((a, x) => a + x, 0); W.forEach((w, j) => { if (sum) s.ways[w] = (s.ways[w] ?? 0) + (flow[j] / sum) * fresh })
  usd += (I * day * h) / 24; s.loot += (I * loot * h) / 24; s.recs += (I * recs * h) / 24; s.usd += usd; s.cum += fresh
  const before = s.t; s.t = t; const now = sums(s), sick = now.i + now.d; if (sick > s.peak) { s.peak = sick; s.peakAt = t }
  if (first) tell({ t, k: 'fire' })
  if (!s.found) { s.sus = Math.min(1, s.sus + 0.9 * R.noise * R.act[fired ? 1 : 0] * (quiet ? 0.08 : 1) * (sick / 2e5) ** 0.45 * h * (1 + s.tests)); if (s.sus >= 1) { find(s, t); tell({ t, k: 'found' }) } }
  for (const k of ['sig', 'patch', 'down'] as const) if (s[k] > before && s[k] <= t) tell({ t, k })
  for (const m of [1e4, 1e5, 1e6, 1e7, 1e8, 1e9]) if (s.cum >= m && !s.said.includes(m)) { s.said.push(m); tell({ t, k: 'n', n: m }) }
  push(s.h, t, [now.i, s.cum, now.p, now.d, h > 0 ? fresh / h : 0, h > 0 ? usd / h : 0, s.usd, s.loot, s.recs])
  if (sick < Math.max(15, s.peak * 0.0004) && t - s.at > 2 * HOUR && (s.found || s.kill || (s.low && t - s.low > 3 * DAY))) { s.end = t; tell({ t, k: 'end' }) } else if (sick < Math.max(15, s.peak * 0.0004)) s.low ||= t; else s.low = 0
  return fresh
}
/** The moment of discovery fixes when the answers of the defenders will be ready. */
export function find(s: Strain, t: number, fast = 1) {
  const b = s.b, u = (k: string) => 0.7 + 0.7 * hash01(`${s.r}${k}${s.ver}`), R = run(s); s.found = t; s.sus = 1; s.sig = Math.round(t + (1.2 + 5 * R.hard) * u('sig') * (1 - 0.6 * s.tests) * HOUR * fast)
  if (b.ways.some(w => w === 'hole' || w === 'pass' || w === 'near')) s.patch = Math.round(t + (9 + 40 * hash01(`${s.r}patch`)) * HOUR * fast); s.down = Math.round(t + (36 + 110 * hash01(`${s.r}down`)) * (b.tricks.includes('spare') ? 3 : 1) * HOUR * fast)
}
export const HELP: Record<Help, { n: string; x: string; ms: number }> = {
  cure: { n: 'Выпустить лекарство', x: 'Антивирусы научатся узнавать вирус через 20 минут', ms: 20 * MIN }, warn: { n: 'Предупредить людей', x: 'Письма и сообщения будут открывать втрое реже', ms: 0 }, patch: { n: 'Закрыть дыру', x: 'Обновление выйдет через полтора часа и начнёт расходиться', ms: 90 * MIN }, down: { n: 'Отключить центр управления', x: 'Через час вирус потеряет хозяина, чистка пойдёт быстрее', ms: 60 * MIN },
}
export function help(s: Strain, k: Help, t: number) { if (s.help[k]) return false; if (!s.found) find(s, t); s.help[k] = t; if (k === 'cure') s.sig = Math.min(s.sig, t + HELP.cure.ms); if (k === 'patch') s.patch = Math.min(s.patch || Infinity, t + HELP.patch.ms); if (k === 'down') s.down = Math.min(s.down || Infinity, t + HELP.down.ms); return true }
/** A new version: antiviruses have to learn again, but they already know the family. */
export function renew(s: Strain, b: Build, t: number) {
  const was = s.b; s.b = b; s.ver++; s.tests = Math.min(0.8, s.tests + 0.16); if (s.found) { s.sig = Math.round(t + (0.8 + 4 * run(s).hard) * (0.7 + 0.7 * hash01(`${s.r}v${s.ver}`)) * (1 - 0.6 * s.tests) * HOUR); if (s.down) s.down = Math.round(t + (40 + 90 * hash01(`${s.r}d${s.ver}`)) * HOUR); s.patch = b.ways.some(w => (w === 'hole' || w === 'pass' || w === 'near') && !was.ways.includes(w)) ? Math.round(t + (12 + 40 * hash01(`${s.r}p${s.ver}`)) * HOUR) : s.patch; s.help = {} }
  s.hush = 0; for (let x = 0; x < N; x++) s.P[x] *= 0.4; if (b.acts.join() !== was.acts.join() || b.fire.k !== was.fire.k || b.fire.h !== was.fire.h) s.fired = b.fire.k === 'now' ? t : b.fire.k === 'after' ? t + b.fire.h * HOUR : 0; s.low = 0
}
/** Steps as large as the speed of the virus allows. */
export function stride(s: Strain) { const m = s.hush || s.kill ? 0 : Math.max(0, ...s.b.ways.map(w => speed(s, w))), last = s.h.a[0][2].at(-1), g = last && last[1] > 0 ? last[5] / last[1] : m; return (g > 1.5 ? 3 : g > 0.4 ? 7 : g > 0.05 ? 15 : 25) * MIN }
export function advance(s: Strain, to: number, A: Around, tell?: (x: Told) => void) { while (s.t < to && !s.end) step(s, Math.min(stride(s), to - s.t), A, tell) }
/** What the constructor shows before the release: the same rules, an average day, nobody interferes. */
export function forecast(b: Build, t: number, days = 14, r = 0.5) {
  const s = newStrain(b, 'x', t, -1, r), I: { t: number; v: number }[] = [], cum: { t: number; v: number }[] = [], ev: Told[] = []; const at = [0, 0, 0]; I.push({ t, v: s.cum })
  while (s.t < t + days * DAY && !s.end) { advance(s, Math.min(t + days * DAY, s.t + (s.t - t < DAY ? 20 : 120) * MIN), CALM, x => ev.push(x)); const n = sums(s); I.push({ t: s.t, v: n.i + n.d }); cum.push({ t: s.t, v: s.cum }) }
  for (const e of ev) if (e.k === 'n' && e.n! >= 1e6 && !at[0]) at[0] = e.t - t; return { I, cum, ev, peak: s.peak, peakAt: s.peakAt - t, all: s.cum, usd: s.usd, loot: s.loot, recs: s.recs, dev: s.dev.slice(), found: s.found ? s.found - t : 0, million: at[0], lands: s.C.filter(x => x >= 1).length }
}
export const about = (k: number) => DEV[k].s
