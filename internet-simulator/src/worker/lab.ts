import { APP_IDX, APPS } from '../data/apps'
import { ACT, DEV, E, GDP_H, HAVE, IX, LAND, nameOf, PER, REG, RG, RGS, rgOf, SEC, SECS, WAY, WAYS } from '../lab/data'
import { Lab, newLab, OPK, OPS } from '../lab/engine'
import { read } from '../lab/hist'
import { secAt, type Cause } from '../lab/life'
import type { Act, Build, Dev, Help, Op, Rg, Sec, Strain } from '../lab/types'
import { CALM, DAY, forecast, HOUR, inLand, isOn, MIN, sums } from '../lab/virus'
import { ATK, ATTACKS, courseOf, DEFENCE_NAME, GROUPS, GUARD, guardPlan, lasting, makeAtk, stageAt, STAGES, valueAt } from '../sim/attacks'
import { big, plural } from '../sim/format'
import { groupOf, inCountry, PROVIDERS } from '../sim/names'
import type { Track } from '../sim/notify'
import type { Sim } from '../sim/sim'
import type { AttackKind, Defence, GameState, Guard, Incident } from '../sim/types'

let sim: Sim, lab: Lab
const NET = new Set(['net', 'land', 'ix', 'dns', 'sat']), C = LAND.length, S = SECS.length
/** What was switched off together: the key of a cause and the objects behind it. */
const behind = new Map<string, string[]>()
const plus = (a: Float32Array, c: number, v: number) => { a[c] = 1 - (1 - a[c]) * (1 - Math.min(0.97, v)) }
/** Everything that is wrong in the world right now, as shares of people without service. */
function causes(): Cause[] {
  const s = sim.s, out: Cause[] = []
  for (const i of s.incidents) { const k = sim.loss(i); if (k < 0.002) continue; const n = sim.w.node(i.target), net = new Float32Array(C), soft = !n || NET.has(n.t) ? 1 : 0.75; for (const [c, p] of i.impact.by) net[c] = Math.min(0.95, (p * k * soft) / Math.max(1, sim.demand[c])); out.push({ i: i.id, nm: i.title, k: 'inc', net }) }
  const g = new Map<string, string[]>(); for (const id in s.offs) { const n = sim.w.node(id), k = id.startsWith('c:') ? id : n ? 'p:' + groupOf(n) : 'cables', l = g.get(k); if (l) l.push(id); else g.set(k, [id]) }
  const offs = [...g].map(([k, ids]) => { const net = new Float32Array(C); let sum = 0; for (const id of ids) { const f = sim.offFactor(id); for (const [c, v] of s.offs[id].by) plus(net, c, v * f) } for (let c = 0; c < C; c++) sum += net[c] * sim.demand[c]; return { k, ids, net, sum } }).sort((a, b) => b.sum - a.sum); behind.clear()
  const rest = offs.splice(14); if (rest.length) { const net = new Float32Array(C); for (const r of rest) for (let c = 0; c < C; c++) plus(net, c, r.net[c]); offs.push({ k: '*', ids: rest.flatMap(r => r.ids), net, sum: 0 }) }
  for (const o of offs) { behind.set('x:' + o.k, o.ids); out.push({ i: 'x:' + o.k, nm: `Выключено вами: ${o.k === '*' ? 'всё остальное' : o.k === 'cables' ? (o.ids.length === 1 ? sim.name(o.ids[0]) : 'кабели') : o.k.startsWith('c:') ? nameOf(o.k.slice(2)) : o.ids.length === 1 ? sim.name(o.ids[0]) : PROVIDERS[o.k.slice(2)] ?? 'объекты'}`, k: 'off', net: o.net }) }
  if (s.breaks) { const now = sim.sites.now(); for (const key in s.breaks) { const f = sim.sites.breakFactor(key), [a, fn] = key.split(':'), x = APP_IDX.get(a); if (f < 0.002 || x === undefined) continue; out.push({ i: 'a:' + key, nm: `Сломано вами: ${APPS[x].name}`, k: 'brk', app: { [a]: Float32Array.from(LAND, (_, c) => (now[x].st[c] === 9 ? 0 : f * (fn ? 0.35 : 1))) } }) } }
  return out
}
/** Has to be called before the world catches up with the clock, so that viruses do not stand still while the game is closed. */
export function attachLab(s: Sim) {
  sim = s; const st = s.s as GameState & { isp?: unknown; fon?: unknown }; delete st.isp; delete st.fon; st.lab ??= newLab(st.seed ^ 0x51f15e, st.time); if (st.lab.t > st.time) st.lab.t = st.time
  const off = new Float64Array(C)
  lab = new Lab(st.lab, {
    now: () => sim.s.time, A: { off, hour: CALM.hour, rest: CALM.rest }, gap: () => (sim.replaying ? Math.max(1900, sim.flowEvery * 0.9) : 1900), causes: () => { for (let c = 0; c < C; c++) off[c] = Math.min(1, Math.max(0, sim.offline[c] / Math.max(1, sim.demand[c]) - lab.lost[c])); return causes() }, freq: () => (sim.s.sandbox ? sim.s.atkFreq ?? 'real' : 'off'),
    toast: (text, tone) => sim.emit({ e: 'toast', text, tone }), news: (h, x, lat, lon, by) => sim.voice?.brief(h, x, '', { lat, lon }, by), say: (c, x, tone) => sim.voice?.say(c, x, tone), hit,
  })
  lab.now(); sim.lost = lab.lost; sim.sick = lab.sick; sim.side = t => lab.tick(t); sim.onAtk = (_, e) => { if (e === 'traced') lab.caught() }
}
/** A virus finds a real server in a country. */
function hit(kind: AttackKind, c: number, x: Strain): boolean {
  if (sim.s.incidents.filter(i => i.atk?.vir).length >= 5) return false; const l = sim.w.nodes.filter(n => ATK[kind].targets.includes(n.t) && n.cc === LAND[c].cc && !n.mine && sim.isOn(n.id) && !sim.s.offs[n.id] && !sim.incidentAt(n.id)); if (!l.length) return false
  return !!sim.infect(kind, l[Math.floor(lab.r() * l.length)].id, x.i, x.b.nm, x.by)
}
const phase = (x: Strain, t: number): { k: 'end' | 'kill' | 'hush' | 'cure' | 'found' | 'fire' | 'calm'; n: string } => x.end ? { k: 'end', n: 'Побеждён' } : x.kill ? { k: 'kill', n: 'Удаляет себя' } : x.hush ? { k: 'hush', n: 'Затаился' } : x.sig && t > x.sig ? { k: 'cure', n: x.down && t > x.down ? 'Без хозяина, лечат' : 'Лечат' } : x.found ? { k: 'found', n: 'Обнаружен, ищут лекарство' } : x.fired && t >= x.fired ? { k: 'fire', n: 'Действует, не замечен' } : { k: 'calm', n: 'Растёт, не замечен' }
const brief = (x: Strain) => { const n = sums(x), t = lab.s.t, last = x.h.a[0][2].at(-1); return { i: x.i, nm: x.b.nm, col: x.b.col, sign: x.b.sign, ver: x.ver, by: x.by, group: x.by < 0 ? '' : x.found ? GROUPS[x.by] : 'неизвестно кто', at: x.at, end: x.end, n: n.i + n.d, i0: n.i, d: n.d, p: n.p, cum: x.cum, usd: bill(x.i)?.usd ?? x.usd, rate: x.end ? 0 : last?.[5] ?? 0, lands: x.C.filter(v => v >= 1).length, peak: x.peak, ph: phase(x, t), found: x.found, sig: x.sig, patch: x.patch, down: x.down, fired: x.fired, seen: x.by < 0 || !!x.found, spark: read(x.h, 0, t - 12 * HOUR, t).map((p, k) => ({ t: p.t, v: p.v + (read(x.h, 3, t - 12 * HOUR, t)[k]?.v ?? 0) })) } }
const bill = (i: string) => lab.s.bill.find(b => b.i === i)
const secs = (v: ArrayLike<number>) => SECS.map((s, k) => ({ s, n: SEC[s].n, v: v[k] })).filter(x => x.v > 0).sort((a, b) => b.v - a.v)
/** The course of a blow for the chart: how strong it is from the beginning to the end. */
const curveOf = (o: { kind: AttackKind; r: number; at: number; atk: NonNullable<Incident['atk']> }, k = 1, n = 70) => { const c = courseOf(o), to = c.end; return { from: o.at, to, over: c.over, found: c.found < Infinity ? c.found : 0, stage: c.stage, p: Array.from({ length: n + 1 }, (_, q) => { const t = o.at + ((to - o.at) * q) / n; return { t, v: Math.min(0.95, valueAt(c, c.harm, t) * k) } }) } }
/** An attack as it would go with these choices, before anything has begun. */
function dry(kind: AttackKind, pow: number, hide: number, army: string, people: number, guard: Partial<Record<Guard, boolean>>, near: string[]) {
  const atk = lasting(makeAtk(kind, 0.5, guard, people, near, -1), pow), plan = guardPlan(kind, atk.d, 0.5, hide, lab.s.heat), t = sim.s.time; atk.own = { nm: '', pow, hide, army, bots: 0, plan }; atk.duty = plan[plan.length - 1][1] + HOUR; const o = { kind, r: 0.5, at: t, atk }; for (const [a, ms] of plan) if (t + ms < courseOf(o).over) atk.acts[a] = t + ms
  return { o, bots: army ? lab.army(army) : 0, plan: plan.filter(x => atk.acts[x[0]]).map(([a, ms]) => ({ a, n: DEFENCE_NAME[a], ms })), chance: Math.min(0.95, Math.max(0.05, 0.45 + 0.35 * lab.s.heat - 0.15 * hide)) }
}
const boost = (kind: AttackKind, bots: number, top: number, k: number) => ((kind === 'ddos' || kind === 'botnet') && bots > 0 ? 1 + Math.min(top, Math.max(0, Math.log10(bots / 1e4)) * k) : 1)
const act = (o: Op) => { const c = courseOf(o), t = sim.s.time, k = stageAt(c, t); return { i: o.i, sec: o.sec, ccs: o.ccs, kind: o.kind, name: ATK[o.kind].name, at: o.at, end: o.end, stage: k, stageN: o.end ? 'Закончилась' : STAGES[k], force: o.end ? 0 : lab.force(o, t), usd: o.usd, now: lab.life.who.get(o.i)?.usd ?? 0, own: o.atk.own!, over: t >= c.over, log: [...o.log].reverse() } }
/** Why something is wrong and what can be done about it. */
type Fix = 'fix' | 'by' | 'on' | 'mend' | 'cure' | 'stop'
function what(i: string): { fix: Fix[]; to: string; ids: string[]; note: string } {
  const b = i.split(':'); if (i.startsWith('x:')) { const ids = behind.get(i) ?? [], up = ids.length > 0 && ids.every(x => sim.s.offs[x]?.up); return { fix: up || !ids.length ? [] : ['on'], to: '', ids, note: up ? 'Уже включается' : `Выключено объектов: ${ids.length}` } }
  if (i.startsWith('a:')) { const key = b.slice(1).join(':'); return { fix: sim.s.breaks?.[key]?.up ? [] : ['mend'], to: key, ids: [], note: sim.s.breaks?.[key]?.up ? 'Уже чинят' : 'Сломано вами' } }
  if (i.startsWith('o')) { const o = lab.s.ops.find(x => x.i === i), t = sim.s.time, c = o && courseOf(o); return { fix: o && !o.end && t < c!.over && !o.atk.own!.leave ? ['stop'] : [], to: i, ids: [], note: o && t >= c!.over ? 'Атака отбита, восстанавливают' : 'Ваша атака' } }
  if (i.startsWith('v')) { const x = lab.strain(i); return { fix: x && !x.end && !x.help.cure && !(x.sig && x.t > x.sig) ? ['cure'] : [], to: i, ids: [], note: x ? phase(x, lab.s.t).n : '' } }
  const inc = sim.s.incidents.find(x => x.id === i); if (!inc) return { fix: [], to: i, ids: [], note: '' }; if (inc.atk?.own) { const c = courseOf(inc), over = sim.s.time >= c.over; return { fix: over || inc.atk.own.leave ? [] : ['stop'], to: i, ids: [], note: over ? 'Атака отбита, восстанавливают' : 'Ваша атака' } }
  return { fix: [...(inc.start ? [] : ['fix' as const]), ...(!inc.atk && !inc.by && inc.bk > 0.05 ? ['by' as const] : [])], to: i, ids: [], note: inc.start ? 'Уже чинят' : 'Никто не чинит' }
}
const causeOut = (i: string, usd: number, sec: ArrayLike<number>, cc: [number, number][]) => { const c = lab.life.causes.find(x => x.i === i); return { i, nm: c?.nm ?? bill(i)?.nm ?? i, k: c?.k ?? 'inc', usd, total: bill(i)?.usd ?? 0, secs: secs(sec).slice(0, 4), cc: cc.map(([x, v]) => ({ cc: LAND[x].cc, n: LAND[x].name, v })), ...what(i) } }
const share = (a: number, b: number) => (b > 0 ? a / b : 0)
export type Layer = 'inf' | 'prot' | 'dmg' | 'sec'

export const labApi = {
  labInfo() {
    const s = lab.s, L = lab.life, t = s.t; return { t, heat: s.heat, now: L.now + lab.direct, direct: lab.direct, usd: s.usd, since: s.since, list: s.list.map(brief).filter(x => x.seen), past: [...s.past].reverse().map(brief), army: lab.army(), armies: lab.mine().filter(x => isOn(x, 'army') && !x.hush && !x.kill).map(x => ({ i: x.i, nm: x.b.nm, col: x.b.col, sign: x.b.sign, n: sums(x).i })), mine: lab.mine().length,
      secs: SECS.map((k, i) => ({ s: k, usd: L.sec[i], h: L.health(i), u: L.units(i), tot: s.tot[i], dry: 0 })), ops: [...s.ops].reverse().slice(0, 20).map(act), hits: sim.s.incidents.filter(i => i.atk?.own).map(i => { const c = courseOf(i), k = stageAt(c, sim.s.time); return { id: i.id, title: i.title, kind: i.kind as AttackKind, name: ATK[i.kind as AttackKind].name, target: sim.name(i.target), at: i.at, stage: STAGES[k], people: Math.round(i.impact.people * sim.loss(i)), over: sim.s.time >= c.over, nm: i.atk!.own!.nm } }), vir: sim.s.incidents.filter(i => i.atk?.vir).map(i => ({ id: i.id, title: i.title, v: i.atk!.vir! })), first: [...L.who].sort((a, b) => b[1].usd - a[1].usd).slice(0, 3).map(([i, w]) => ({ i, nm: L.causes.find(c => c.i === i)?.nm ?? '', usd: w.usd })), n: L.who.size }
  },
  /** Numbers for the colours of the map: [people or money behind it, value]. */
  labMap(k: Layer, id = '') {
    const o: Record<string, [n: number, v: number]> = {}, pulse: [string, number][] = [], l = id && k !== 'sec' ? [lab.strain(id)].filter(x => x && !x.end) as Strain[] : lab.s.list.filter(x => x.by < 0 || x.found), q = k === 'sec' ? secAt[(id || 'pay') as Sec] : 0
    for (let c = 0; c < C; c++) {
      const cc = LAND[c].cc, all = HAVE[c].reduce((a, b) => a + b, 0); let n = 0, v = 0; if (k === 'inf') { for (const x of l) n += inLand(x, c); v = share(n, all); if (n >= 1) pulse.push([cc, n]) } else if (k === 'prot') { for (const x of l) { let p = 0, z = 0; for (let j = c * 5; j < c * 5 + 5; j++) { p += x.P[j]; z += x.P[j] + x.I[j] + x.D[j] } if (z >= 1) { n += z; v += p } } v = share(v, n) } else if (k === 'dmg') { n = lab.life.part[c]; v = n / GDP_H[c]; if (n > 500) pulse.push([cc, n]) } else { v = lab.life.loss[c * S + q]; n = lab.life.usd[c * S + q]; if (v > 0.01) pulse.push([cc, n + 1]) } if (n > 0.5) o[cc] = [n, Math.min(1, v)]
    } return { o, pulse }
  },
  labStrain(i: string) {
    const x = lab.strain(i); if (!x) return null; const t = lab.s.t, n = sums(x), b = bill(i), sum = Object.values(x.ways).reduce((a, v) => a + v!, 0); return { ...brief(x), b: x.b, t, loot: x.loot, recs: x.recs, own: x.usd, sus: x.sus, tests: x.tests, hush: x.hush, kill: x.kill, help: x.help, hits: x.hits, peakAt: x.peakAt, on: x.b.acts.filter(a => isOn(x, a)), ev: [...x.ev].reverse(), dev: x.dev, now: n.by, have: DEV.map((_, k) => HAVE.reduce((a, h) => a + h[k], 0)), ways: WAYS.filter(w => x.ways[w]).map(w => ({ w, n: WAY[w].n, v: x.ways[w]!, p: share(x.ways[w]!, sum) })).sort((a, b) => b.v - a.v), cc: LAND.map((c, k) => ({ cc: c.cc, n: c.name, v: x.C[k], now: x.end ? 0 : inLand(x, k) })).filter(c => c.v >= 1).sort((a, b) => b.v - a.v).slice(0, 8), secs: b ? secs(b.sec).slice(0, 6) : [], inc: sim.s.incidents.filter(q => q.atk?.vir === i).map(q => ({ id: q.id, title: q.title })) }
  },
  /** Curves of one or more viruses. Columns: 0 infected and working, 1 ever, 2 protected, 3 broken, 4 new an hour, 5 $ an hour, 6 $, 7 loot, 8 records; 9 = 0 + 3. `rel` counts time from the release. */
  labSeries(ids: string[], m: number[], span: number, rel = false) {
    const lines = ids.flatMap(i => { const x = lab.strain(i); if (!x) return []; const to = x.end || lab.s.t, from = rel || !span ? x.at : Math.max(x.at, lab.s.t - span); return m.map(k => { const d = k === 9 ? read(x.h, 3, from, to) : [], p = read(x.h, k === 9 ? 0 : k, from, to).map((q, j) => ({ t: rel ? q.t - x.at : q.t, v: q.v + (d[j]?.v ?? 0) })); return { id: `${i}:${k}`, i, m: k, name: x.b.nm, col: x.b.col, p, a: x.at, b: to } }) }), t = lab.s.t
    return { from: rel ? 0 : span ? t - span : Math.min(t, ...lines.map(l => l.a)), to: rel ? Math.max(HOUR, ...lines.map(l => l.b - l.a)) : span ? t : Math.max(...lines.map(l => l.b), 0) || t, lines, marks: ids.length === 1 && !rel ? (x => (x ? ([['fired', 'Начал действовать'], ['found', 'Обнаружен'], ['sig', 'Лекарство'], ['patch', 'Дыру закрыли'], ['down', 'Центр отключён']] as const).filter(([k]) => x[k] && x[k] <= (x.end || t)).map(([k, n]) => ({ t: x[k], n, k })) : []))(lab.strain(ids[0])) : [] }
  },
  labForecast(b: Build, days = 14) { const r = forecast(b, sim.s.time, days); return { ...r, t: sim.s.time } },
  labCuts(i: string, by: 'region' | 'country' | 'dev') {
    const x = lab.strain(i); if (!x) return []; const rows = new Map<string, { n: string; cum: number; now: number; d: number; p: number; all: number }>(), put = (k: string, n: string, c: number, q: number) => { const r = rows.get(k) ?? { n, cum: 0, now: 0, d: 0, p: 0, all: 0 }; if (!x.end) { r.now += x.I[c * 5 + q]; r.d += x.D[c * 5 + q]; r.p += x.P[c * 5 + q] } r.all += HAVE[c][q]; rows.set(k, r) }
    for (let c = 0; c < C; c++) { for (let q = 0; q < 5; q++) if (by === 'dev') put('' + q, DEV[q].n, c, q); else put(by === 'region' ? REG[c] : LAND[c].cc, by === 'region' ? RG[REG[c]] : LAND[c].name, c, q); if (by !== 'dev') rows.get(by === 'region' ? REG[c] : LAND[c].cc)!.cum += x.C[c] } if (by === 'dev') for (let q = 0; q < 5; q++) rows.get('' + q)!.cum = x.dev[q]; return [...rows].map(([k, r]) => ({ k, ...r })).filter(r => r.cum >= 1).sort((a, b) => b.cum - a.cum)
  },
  labCountry(cc: string) {
    const c = IX.get(cc); if (c === undefined) return null; const L = lab.life, dry = lab.s.dry[cc]; return { cc, name: LAND[c].name, rg: rgOf(cc), rgn: RG[rgOf(cc)], pop: LAND[c].pop, have: HAVE[c], usd: L.part[c], gdp: E[cc]?.[0] ?? 0, est: GDP_H[c], off: share(sim.offline[c], sim.demand[c]), hour: CALM.hour(c, sim.s.time), cut: !!sim.s.offs['c:' + cc], vir: lab.s.list.filter(x => x.by < 0 || x.found).map(x => ({ i: x.i, nm: x.b.nm, col: x.b.col, sign: x.b.sign, n: inLand(x, c), cum: x.C[c], ph: phase(x, lab.s.t).n })).filter(x => x.cum >= 1).sort((a, b) => b.n - a.n), secs: SECS.map((s, k) => ({ s, l: L.loss[c * S + k], usd: L.usd[c * S + k], u: L.units(k, c), dry: dry?.[k] ?? 0 })) }
  },
  labWhy(cc: string, s: Sec) { const c = IX.get(cc); if (c === undefined) return []; const m = new Map<string, { i: string; nm: string; l: number; how: string }>(); for (const p of lab.life.why(c, s)) { const nm = lab.life.causes.find(x => x.i === p.i)?.nm ?? '', key = p.i + p.how, q = m.get(key); if (q) q.l += p.l; else m.set(key, { i: p.i, nm, l: p.l, how: p.how === 'net' ? 'нет связи' : p.how === 'dev' ? 'заражены устройства' : p.how === 'app' ? 'не работает сайт' : p.how === 'op' ? 'прямой удар' : `стоит: ${SEC[p.how].n.toLowerCase()}` }) } return [...m.values()].sort((a, b) => b.l - a.l).slice(0, 5) },
  /** Everyday life: every sector of the world. */
  labLife() { const L = lab.life, t = lab.s.t; return { t, now: L.now + lab.direct, direct: lab.direct, usd: lab.s.usd, since: lab.s.since, secs: SECS.map((s, k) => { let n = 0, w = 0, d = 0; for (let c = 0; c < C; c++) { if (L.loss[c * S + k] > 0.05) n++; const q = lab.s.dry[LAND[c].cc]?.[k] ?? 0, u = L.usd[c * S + k]; w += u; d += q * u } return { s, usd: L.sec[k], h: L.health(k), u: L.units(k), tot: lab.s.tot[k], n, dry: share(d, w), spark: read(lab.s.h, 2 + k, t - 6 * HOUR, t) } }) } },
  labSector(s: Sec) {
    const L = lab.life, k = secAt[s], list = LAND.map((c, i) => ({ cc: c.cc, n: c.name, l: L.loss[i * S + k], usd: L.usd[i * S + k], u: L.units(k, i), dry: lab.s.dry[c.cc]?.[k] ?? 0 })).filter(x => x.l > 0.005).sort((a, b) => b.usd - a.usd), who = [...L.who].map(([i, w]) => ({ i, nm: L.causes.find(c => c.i === i)?.nm ?? '', usd: w.sec[k] })).filter(x => x.usd > 0).sort((a, b) => b.usd - a.usd); let all = 0; for (let c = 0; c < C; c++) all += PER[c][k]
    return { s, h: L.health(k), usd: L.sec[k], u: L.units(k), all, tot: lab.s.tot[k], n: list.length, list: list.slice(0, 40), who: who.slice(0, 6), t: lab.s.t }
  },
  /** Money lost over time, by sector. */
  labLoss(span: number, only = '') {
    const s = lab.s, t = s.t, from = span ? t - span : s.since, a = Math.max(from, s.since), col = (k: number) => read(s.h, k, a, t), list = only ? [only as Sec] : SECS; const marks = s.bill.filter(b => b.a >= from && b.usd > 1e6).sort((x, y) => y.usd - x.usd).slice(0, 6).map(b => ({ t: b.a, n: b.nm })); return { from, to: t, since: s.since, all: col(0), total: col(1), lines: list.map(q => ({ s: q, n: SEC[q].n, p: col(2 + secAt[q]) })), direct: col(14), marks }
  },
  labFirst() { return [...lab.life.who].filter(x => x[1].usd >= 1).sort((a, b) => b[1].usd - a[1].usd).slice(0, 25).map(([i, w]) => causeOut(i, w.usd, w.sec, [...w.cc].sort((a, b) => b[1] - a[1]).slice(0, 3))) },
  labBills() { return [...lab.s.bill].filter(b => b.usd >= 1).sort((a, b) => b.usd - a.usd).slice(0, 40).map(b => ({ i: b.i, nm: b.nm, k: b.k, a: b.a, b: b.b, usd: b.usd, now: b.now, secs: secs(b.sec).slice(0, 3) })) },
  /** The price of one incident, or null if it cost nothing. */
  labCost(i: string) { const w = lab.life.who.get(i), b = bill(i); if (!b || b.usd < 1) return null; let units = ''; const top = secs(b.sec)[0]; if (w) { const k = SECS.findIndex((_, q) => w.sec[q] === Math.max(...w.sec)); const s = SEC[SECS[k]], u = lab.life.units(k) * share(w.sec[k], lab.life.sec[k]); if (u >= 1) units = `${s.done} ${big(u)} ${plural(u, ...s.unit)} в час` } return { usd: b.usd, now: w?.usd ?? 0, secs: secs(w ? w.sec : b.sec).slice(0, 4), units, top: top?.n ?? '' } },
  // ---- orders
  labRelease(b: Build) { const x = lab.release(b); return typeof x === 'string' ? { no: x, i: '' } : { no: '', i: x.i } },
  labAct(i: string, k: Parameters<Lab['act']>[1], ccs?: string[], n?: number) { return lab.act(i, k, ccs, n) }, labHelp(i: string, k: Help) { return lab.help(i, k) }, labTune(i: string, b: Build) { return lab.tune(i, b) },
  labForget(i: string) { lab.s.past = lab.s.past.filter(x => x.i !== i) },
  labStrike(o: Parameters<Lab['strike']>[0]) { const i = lab.strike(o); if (i) lab.now(); return i },
  labOrder(i: string, k: 'more' | 'swap' | 'leave') { const no = i.startsWith('o') ? lab.order(i, k) : sim.order(i, k); if (no) sim.emit({ e: 'toast', text: no, tone: 'info' }); return no },
  /** One press for every kind of trouble. */
  labFix(i: string, f: Fix) { const w = what(i); if (f === 'fix') sim.fix(i); else if (f === 'by') sim.bypass(sim.s.incidents.find(x => x.id === i)?.target ?? ''); else if (f === 'on') sim.switchObjects(w.ids, true, 'Включить всё'); else if (f === 'mend') sim.mendSite(w.to); else if (f === 'cure') lab.help(i, 'cure'); else labApi.labOrder(i, 'leave') },
  labOp(i: string) { const o = lab.s.ops.find(x => x.i === i); if (!o) return null; const w = lab.life.who.get(i), v = curveOf(o, [0.3, 0.5, 0.75][o.atk.own!.pow - 1] * boost(o.kind, o.atk.own!.bots, 0.8, 0.2)); return { ...act(o), curve: v, secs: w ? secs(w.sec).slice(0, 5) : [], cc: w ? [...w.cc].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([c, x]) => ({ cc: LAND[c].cc, n: LAND[c].name, v: x })) : [] } },
  /** What can be done to an object, and how it is protected. */
  labTarget(target: string) { const id = sim.victim(target); if (!id) return null; const n = sim.w.node(id); if (!n) return null; const def = sim.ns(id).def ?? {}; return { id, name: sim.name(id), city: n.city, srv: n.srv, busy: !!sim.incidentAt(id) || !!sim.s.offs[id], guards: (Object.keys(GUARD) as Guard[]).filter(g => def[g]).map(g => GUARD[g].name), kinds: ATTACKS.filter(k => ATK[k].targets.includes(n.t)) } },
  labPlan(o: { target: string; kind: AttackKind; pow: number; hide: number; army: string }) {
    const id = sim.victim(o.target); if (!id || !sim.w.node(id)) return null; const im = sim.impact(o.kind, id, -1), d = dry(o.kind, o.pow, o.hide, o.army, im.people, { ...sim.ns(id).def }, sim.neighbours(id, 4 + o.pow * 2)), k = [0.65, 1, 1.4][o.pow - 1] * boost(o.kind, d.bots, 0.9, 0.22), v = curveOf(d.o, 1)
    return { curve: v, people: Math.round(im.people * Math.min(1.8, k)), plan: d.plan, chance: d.plan.some(p => p.a === 'trace') ? d.chance : d.chance * 0.8, bots: d.bots, by: im.by.slice(0, 4).map(([c]) => LAND[c].name), inf: d.o.atk.inf.length }
  },
  labAttack(o: { target: string; kind: AttackKind; pow: number; hide: number; army: string; nm: string }) { const id = sim.victim(o.target); if (!id) return { id: '', no: 'Цель не найдена' }; if (sim.incidentAt(id)) return { id: '', no: 'Там уже идёт сбой, выберите другую цель' }; if (sim.s.offs[id]) return { id: '', no: 'Этот объект выключен' }; const i = sim.strike(o.kind, id, { nm: o.nm, pow: o.pow, hide: o.hide, army: o.army, bots: o.army ? lab.army(o.army) : 0, heat: lab.s.heat }); return i ? { id: i.id, no: '' } : { id: '', no: 'Сюда не подобраться' } },
  /** The same forecast for a blow at everyday life. */
  labPlanSec(o: { sec: Sec; ccs: string[]; kind: AttackKind; pow: number; hide: number; army: string }) {
    const d = dry(o.kind, o.pow, o.hide, o.army, 0, {}, []), v = curveOf(d.o, [0.3, 0.5, 0.75][o.pow - 1] * boost(o.kind, d.bots, 0.8, 0.2)), k = secAt[o.sec], s = SEC[o.sec]; let area = 0; for (let q = 1; q < v.p.length; q++) area += ((v.p[q].v + v.p[q - 1].v) / 2) * ((v.p[q].t - v.p[q - 1].t) / HOUR); const top = Math.max(...v.p.map(p => p.v)); let usd = 0, u = 0; for (const cc of o.ccs) { const c = IX.get(cc); if (c === undefined) continue; usd += GDP_H[c] * s.share * area * (1 - s.cover * 0.5); u += PER[c][k] * area * (1 - s.cover * 0.5) } return { curve: v, top, usd, units: u, plan: d.plan, chance: d.chance, bots: d.bots }
  },
  labConst() { return { ops: OPS, opk: OPK, land: LAND.map((c, i) => ({ cc: c.cc, n: c.name, r: REG[i] as Rg, v: HAVE[i][1] + HAVE[i][0], where: inCountry(c.cc, c.name) })).sort((a, b) => b.v - a.v), rg: RGS.map(r => ({ r, n: RG[r], ccs: LAND.filter((_, i) => REG[i] === r).map(c => c.cc) })) } },
}
export type { Act, Build, Defence, Dev, Help, Rg, Sec }
export const labTrim = () => lab?.trim()
/** What the viruses of the player will do while the game is closed: short news for the shade. */
export function labTracks(until: number, shift: number): Track[] {
  if (!lab || !lab.s.list.some(x => x.by < 0)) return []; const t0 = sim.s.time, out: Track[] = []
  for (const e of lab.ahead(Math.min(until, t0 + 3 * DAY))) { if (e.t < t0 + 5 * MIN) continue; const l = LAND[e.at], n = `«${e.nm}»`, sum = `Заражено устройств: ${big(e.cum)}`, [title, text] = ({ n: [`Вирус ${n}: ${big(e.n)} заражённых`, `Больше всего ${inCountry(l.cc, l.name)}.`], found: [`Вирус ${n} обнаружен`, `${sum}. Защитники разбирают образец и готовят лекарство.`], sig: [`Готово лекарство от ${n}`, `${sum}. Дальше вирус будет расти медленнее.`], down: [`Центр управления ${n} отключён`, `${sum}. Вирус остался без хозяина.`], fire: [`Вирус ${n} начал действовать`, `${sum}.`], end: [`Вирус ${n} побеждён`, `За всё время: ${big(e.cum)} устройств.`], patch: ['', ''] } as Record<string, [string, string]>)[e.k]; out.push({ id: `lab:${e.i}:${e.k}${e.n || ''}`, at: e.t + shift, title, short: e.nm, text, info: 1, place: l.name, people: 0, devices: Math.round(e.cum), servers: 0, duty: 0, dutyBy: 0, byMs: 0, bk: 0, stages: [], start: 0, by: 0, mine: true, lat: l.lat, lon: l.lon, line: [], sites: '', fav: [] }) } return out
}
export const labFor = () => lab
export { ACT }
