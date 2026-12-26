import { big } from '../sim/format'
import { ATK, courseOf, DEFENCE_NAME, guardPlan, lasting, makeAtk, stageAt, valueAt } from '../sim/attacks'
import { inCountry } from '../sim/names'
import { nextRand } from '../sim/rng'
import type { AttackKind, Defence, Frequency, Tone } from '../sim/types'
import { ACT, ACTS, ALL, BLANK, E, HAVE, IX, LAND, RECIPES, RICH, SEC, SECS, STRANGERS, WAY, WAYS } from './data'
import { newHist, push } from './hist'
import { Life, secAt, type Cause } from './life'
import type { Act, Bill, Build, Dev, Help, LabState, Op, Sec, Strain } from './types'
import { advance, type Around, CALM, DAY, help, HOUR, isOn, MIN, newStrain, renew, sow, sums, type Told } from './virus'
import { CURED, LIFE, PEOPLE, SECNEWS } from './words'

export interface World { now: () => number; A: Around; gap: () => number /* how often everyday life is worked out, ms */; causes: () => Cause[]; freq: () => Frequency; toast: (x: string, tone: 'ok' | 'info' | 'bad') => void; news: (h: string, x: string, lat: number, lon: number, by?: 0 | 1 | 2) => void; say: (c: number, x: string, tone: Tone) => void; hit: (kind: AttackKind, c: number, s: Strain) => boolean }
const C = LAND.length, S = SECS.length, GAP: Record<Frequency, number> = { off: 0, rare: 900, real: 260, often: 60, chaos: 9 }
export const MAX = 6
export const newLab = (seed: number, t: number): LabState => ({ v: 1, t, rng: seed | 0, n: 1, list: [], past: [], ops: [], heat: 0, nextN: t + 40 * HOUR, dry: {}, bill: [], tot: Array(S).fill(0), usd: 0, since: t, h: newHist(), ach: [] })
const usd = (v: number) => `${big(v)} $`, cap = (s: string) => s[0].toUpperCase() + s.slice(1), where = (c: number) => { const p = inCountry(LAND[c].cc, LAND[c].name); return p.startsWith('(') ? `в стране ${LAND[c].name}` : p }
/** Kinds that make sense against a service, and which services can be chosen at all. Hospitals and emergency calls are left alone on purpose. */
export const OPK: AttackKind[] = ['ddos', 'ransom', 'wiper', 'insider', 'phish'], OPS = SECS.filter(s => s !== 'hosp' && s !== 'sos')

export class Lab {
  life: Life; lost = new Float64Array(C); sick = new Float64Array(C); direct = 0 /* $ an hour that viruses cost by themselves */; private lifeAt = 0; private talkAt = 0; private secSaid = new Map<string, number>()
  constructor(public s: LabState, private w: World) { this.life = new Life(s); this.shares() }
  r() { return nextRand(this.s) }
  private one<X>(l: readonly X[]): X { return l[Math.floor(this.r() * l.length)] }
  strain(i: string) { return this.s.list.find(x => x.i === i) ?? this.s.past.find(x => x.i === i) }
  mine() { return this.s.list.filter(x => x.by < 0) }

  // ---------------------------------------------------------------- time
  /** Brings everything to the moment `t`. While the game is open it is called several times a second. */
  tick(t: number) {
    const s = this.s, dt = t - s.t; if (dt < 900) return; const from = s.t; let direct = 0
    for (const x of [...s.list]) { const was = x.usd; advance(x, t, this.w.A, e => this.told(x, e)); direct += x.usd - was; const b = this.bill(x.i, `Вирус «${x.b.nm}»`, 'vir', x.at); b.usd += x.usd - was; if (x.end) this.bury(x) }
    this.direct = direct / (dt / HOUR); s.usd += direct; s.heat *= Math.exp(-dt / (3 * DAY)); if (s.heat < 0.004) s.heat = 0; s.t = t; this.shares()
    for (const o of s.ops) this.settle(o); s.ops = s.ops.filter(o => !o.end || t - o.end < 30 * DAY).slice(-40)
    const gap = this.w.gap(); if (t - this.lifeAt >= gap || t < this.lifeAt) { const d = Math.min(t - from + gap, this.lifeAt ? Math.max(0, t - this.lifeAt) : dt); this.lifeAt = t; this.live(t, d) }
    this.blows(dt); this.strangers(t); if (t >= this.talkAt) { this.talkAt = t + (3 + 9 * this.r()) * MIN; this.talk() }
  }
  private look() { this.life.step(this.all(), this.s.t, 0, this.w.A.hour, this.w.A.rest) }
  /** After an order the numbers change at once, not with the next step. */
  now() { this.shares(); this.look() }
  /** Broken devices as shares: who loses the connection, which servers are out. */
  private shares() {
    this.lost.fill(0); this.sick.fill(0); for (const x of this.s.list) for (let c = 0; c < C; c++) { const h = HAVE[c], o = c * 5; this.lost[c] += (0.75 * x.D[o]) / h[0] + (0.2 * x.D[o + 1]) / Math.max(1, h[1]) + (0.22 * x.D[o + 3]) / Math.max(1, h[3]); this.sick[c] += (x.D[o + 2] + x.I[o + 2] * 0.25) / h[2] }
    for (let c = 0; c < C; c++) { this.lost[c] = Math.min(0.7, this.lost[c]); this.sick[c] = Math.min(0.8, this.sick[c]) }
  }
  private all(): Cause[] {
    const l = this.w.causes().slice(), t = this.s.t
    for (const x of this.s.list) { if (!x.D.some(v => v > 0.5)) continue; const dev = new Float32Array(C * 5); for (let c = 0; c < C; c++) for (let k = 0; k < 5; k++) dev[c * 5 + k] = x.D[c * 5 + k] / Math.max(1, HAVE[c][k]); l.push({ i: x.i, nm: `Вирус «${x.b.nm}»`, k: 'vir', dev, spare: x.b.spare }) }
    for (const o of this.s.ops) if (!o.end) { const v = this.force(o, t); if (v <= 0.0005) continue; const cc = new Float32Array(C); for (const x of o.ccs) cc[IX.get(x)!] = v * (1 - 0.25 * RICH[IX.get(x)!]); l.push({ i: o.i, nm: `Удар: ${SEC[o.sec].n.toLowerCase()}`, k: 'op', sec: { s: secAt[o.sec], cc } }) }
    return l
  }
  private live(t: number, dt: number) {
    const L = this.life, s = this.s; L.step(this.all(), t, dt, this.w.A.hour, this.w.A.rest); const h = dt / HOUR
    for (const c of L.causes) { const w = L.who.get(c.i); if (!w || w.usd < 1) continue; const b = this.bill(c.i, c.nm, c.k, t); b.nm = c.nm; b.usd += w.usd * h; b.now = w.usd; w.sec.forEach((v, k) => (b.sec[k] += v * h)); b.cc = [...w.cc].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([x, v]) => [LAND[x].cc, Math.round(v)]); b.b = 0; if (c.k === 'op') s.ops.find(o => o.i === c.i)!.usd = b.usd }
    for (const b of s.bill) if (!b.b && !L.who.has(b.i)) { b.now = 0; if (!(b.k === 'vir' && s.list.some(x => x.i === b.i))) b.b = t; b.cc = [] }
    if (s.bill.length > 90) { const keep = new Set([...s.bill].sort((a, b) => +!b.b - +!a.b || b.usd * (t - b.b < 3 * DAY ? 10 : 1) - a.usd * (t - a.b < 3 * DAY ? 10 : 1)).slice(0, 70)); s.bill = s.bill.filter(b => keep.has(b)) }
    push(s.h, t, [L.now + this.direct, s.usd, ...L.sec, this.direct])
  }
  private bill(i: string, nm: string, k: Bill['k'], a: number): Bill { let b = this.s.bill.find(x => x.i === i); if (!b) this.s.bill.push((b = { i, nm, k, a, b: 0, usd: 0, sec: Array(S).fill(0), now: 0, cc: [] })); return b }

  // ---------------------------------------------------------------- viruses
  release(b: Build): Strain | string {
    if (this.mine().length >= MAX) return `Сразу можно вести не больше ${MAX} вирусов`; if (!b.ways.length || !b.aims.length || !b.acts.length || !b.start.length) return 'Не хватает деталей'
    const x = newStrain(structuredClone({ ...b, nm: b.nm.trim() || 'Без имени' }), `v${this.s.n++}`, this.s.t, -1, this.r()); if (x.cum <= 0) return 'Там нет подходящих устройств. Выберите другую страну или цель'
    this.s.list.push(x); this.note(x, `Вирус выпущен: ${b.start.map(c => LAND[IX.get(c)!].name).join(', ')}`, 'start'); this.now(); return x
  }
  private note(x: Strain, text: string, k: Strain['ev'][number]['k']) { x.ev.push({ t: x.t, x: text, k }); if (x.ev.length > 60) x.ev.splice(1, 1) }
  act(i: string, k: 'fire' | 'hush' | 'wake' | 'kill' | 'sow', ccs: string[] = [], n = 1e4): string {
    const x = this.s.list.find(q => q.i === i), t = this.s.t; if (!x) return 'Этого вируса больше нет'
    if (k === 'fire') { if (x.fired && x.fired <= t) return 'Уже действует'; x.fired = t + 1; this.note(x, 'Вы дали команду действовать', 'you') } else if (k === 'hush') { x.hush = t; this.note(x, 'Вирус затаился', 'you') } else if (k === 'wake') { x.hush = 0; this.note(x, 'Вирус снова распространяется', 'you') } else if (k === 'kill') { x.kill = t; x.hush = t; this.note(x, 'Вы приказали вирусу удалить себя', 'you') }
    else { const m = sow(x, ccs, n); if (m < 1) return 'Там вирусу не за что зацепиться'; this.note(x, `Новая волна: ${ccs.map(c => LAND[IX.get(c)!].name).join(', ')}, устройств ${big(m)}`, 'you') } this.now(); return ''
  }
  help(i: string, k: Help): string { const x = this.s.list.find(q => q.i === i); if (!x) return 'Этого вируса больше нет'; const was = x.found; if (!help(x, k, this.s.t)) return 'Уже сделано'; this.note(x, { cure: 'Вы помогли защитникам с лекарством', warn: 'Людей предупредили', patch: 'Вы торопите обновление, которое закроет дыру', down: 'Центр управления нашли с вашей помощью' }[k], 'def'); if (!was) this.told(x, { t: this.s.t, k: 'found' }); return '' }
  tune(i: string, b: Build): string { const x = this.s.list.find(q => q.i === i); if (!x) return 'Этого вируса больше нет'; if (!b.ways.length || !b.aims.length || !b.acts.length) return 'Не хватает деталей'; renew(x, structuredClone({ ...b, nm: b.nm.trim() || x.b.nm }), this.s.t); this.note(x, `Версия ${x.ver}: ${b.ways.map(w => WAY[w].n.toLowerCase()).join(', ')}; ${b.acts.map(a => ACT[a].n.toLowerCase()).join(', ')}`, 'you'); this.now(); return '' }
  private bury(x: Strain) { this.s.list = this.s.list.filter(q => q !== x); x.I = []; x.P = []; x.D = []; x.C = x.C.map(v => Math.round(v)); this.s.past.push(x); if (this.s.past.length > 14) this.s.past.shift() }
  private told(x: Strain, e: Told) {
    const n = x.b.nm, me = x.by < 0, top = LAND.map((_, c) => [c, x.C[c]] as const).sort((a, b) => b[1] - a[1]), c = top[0][0], at = LAND[c], tell = (h: string, y: string, by: 0 | 1 | 2 = 1) => this.w.news(h, y, at.lat, at.lon, by), sum = x.cum, dev = `Заражено устройств: ${big(sum)}, стран: ${x.C.filter(v => v >= 1).length}.`
    if (e.k === 'n') { this.note(x, `Заражён${e.n! >= 1e6 ? '' : 'о'} ${big(e.n!)} ${e.n! >= 1e6 ? 'устройств' : 'устройств'}`.replace('Заражён ', 'Заражено '), 'grow'); if (x.found && e.n! >= 1e5) tell(`«${n}»: уже ${big(e.n!)} заражённых устройств`, `Больше всего ${where(c)}. ${x.sig > e.t ? 'Лекарства пока нет.' : 'Лекарство уже есть, обновите антивирус.'}`, 0); if (me && e.n! >= 1e6) this.w.toast(`«${n}»: заражено ${big(e.n!)}`, 'ok') }
    else if (e.k === 'found') { this.note(x, `Вирус обнаружен, заражено было ${big(sum)}`, 'def'); tell(`Обнаружен новый вирус «${n}»`, `${dev} Он ${x.b.acts.map(a => ACT[a].n.toLowerCase()).join(' и ')}. Эксперты разбирают образец.`); this.w.toast(me ? `«${n}» обнаружили. Готовят лекарство` : `Новый чужой вирус «${n}»`, 'bad') }
    else if (e.k === 'fire') { this.note(x, 'Вирус начал действовать', 'act'); if (sum > 3e4) tell(`«${n}» перешёл к делу`, `Заражённые устройства: ${x.b.acts.map(a => ACT[a].n.toLowerCase()).join(', ')}. ${dev}`, 0) }
    else if (e.k === 'sig') { this.note(x, 'Готово лекарство: антивирусы узнают вирус', 'def'); tell(`Есть лекарство от «${n}»`, 'Антивирусы получили обновление. Через несколько часов оно дойдёт до большинства устройств.'); if (me) this.w.toast(`Лекарство от «${n}» готово`, 'info') }
    else if (e.k === 'patch') { this.note(x, 'Вышло обновление, которое закрывает дыру', 'def'); tell(`Дыру, через которую шёл «${n}», закрыли`, 'Обновите устройства. Камеры и роутеры обновляются медленнее всего.') }
    else if (e.k === 'down') { this.note(x, 'Центр управления отключён', 'def'); tell(`«${n}» остался без хозяина`, `Центр управления отключён. Чистка пойдёт быстрее. ${dev}`, 0); if (me) { this.s.heat = Math.min(1, this.s.heat + 0.12); this.w.toast(`Центр управления «${n}» отключён`, 'bad') } }
    else { this.note(x, 'Вирус исчез', 'end'); if (sum > 1e4) tell(`Вирус «${n}» побеждён`, `${dev} Ущерб: ${usd(this.s.bill.find(b => b.i === x.i)?.usd ?? x.usd)}.`, 0) }
  }
  /** A virus on servers sooner or later stops something real: a data centre, a cloud region. */
  private blows(dt: number) {
    for (const x of this.s.list) {
      const kind = x.b.acts.filter(a => isOn(x, a)).map(a => ACT[a].blow).find(Boolean); if (!kind || x.kill || x.hush || !x.b.aims.includes(2)) continue; const n = sums(x).by[2] / ALL[2]; if (n < 1e-5) continue; x.next ||= 0.5 + this.r(); x.next -= (Math.min(1.3, 9 * Math.sqrt(n)) * Math.min(dt, 6 * HOUR)) / HOUR; if (x.next > 0) continue; x.next = 0.5 + this.r()
      let q = this.r(), c = 0; const w = LAND.map((_, i) => x.I[i * 5 + 2] + x.D[i * 5 + 2]), W = w.reduce((a, b) => a + b, 0); q *= W; for (; c < C - 1 && (q -= w[c]) > 0; c++); if (this.w.hit(kind, c, x)) { x.hits++; if (x.hits < 12) this.note(x, `Добрался до серверов ${where(c)}`, 'act') }
    }
  }
  /** Invented groups also release viruses now and then. Nobody but the player and the defenders can stop them. */
  private strangers(t: number) {
    const f = GAP[this.w.freq()]; if (!f) { this.s.nextN = t + 40 * HOUR; return } if (this.s.nextN - t > f * 3 * HOUR) this.s.nextN = t + f * HOUR * (0.3 + this.r()); if (t < this.s.nextN) return; this.s.nextN = t + f * HOUR * (0.4 + 1.3 * this.r()); if (this.s.list.filter(x => x.by >= 0).length >= 3) return
    const used = new Set([...this.s.list, ...this.s.past].map(x => x.b.nm)), names = STRANGERS.filter(n => !used.has(n)), src = this.one(RECIPES).b, big1 = LAND.map((c, i) => [c.cc, HAVE[i][1]] as const).sort((a, b) => b[1] - a[1]).slice(0, 45)
    const b: Build = { ...BLANK, ...src, nm: this.one(names.length ? names : STRANGERS), col: this.one(['#ff7a45', '#8fce5a', '#4F86E8', '#D55181']), sign: Math.floor(this.r() * 6), ways: [...new Set([this.one(WAYS), src.ways[0]])], acts: [this.r() < 0.5 ? src.acts[0] : this.one(ACTS.filter(a => a !== 'army'))] as Act[], aims: [...new Set([...src.aims, 1])] as Dev[], hide: Math.floor(this.r() * 4), wave: 1, fire: { k: 'after', h: Math.round(3 + this.r() * 24) }, start: [this.one(big1)[0]], regs: [], spare: false }
    const x = newStrain(b, `v${this.s.n++}`, t, Math.floor(this.r() * 10), this.r()); if (x.cum > 0) { this.s.list.push(x); this.note(x, `Первое заражение: ${LAND[IX.get(b.start[0])!].name}`, 'start') }
  }
  /** People talk about viruses and about things that have stopped working. */
  private talk() {
    const L = this.life, t = this.s.t, v = this.s.list.filter(x => x.found && !x.kill).map(x => ({ x, n: sums(x) })).filter(x => x.n.i + x.n.d > 5e4)
    if (v.length && this.r() < 0.6) { const { x } = this.one(v), w = LAND.map((_, i) => Math.sqrt(x.C[i])); let q = this.r() * w.reduce((a, b) => a + b, 0), c = 0; for (; c < C - 1 && (q -= w[c]) > 0; c++); const on = x.b.acts.filter(a => isOn(x, a)), cured = x.sig && t > x.sig + 5 * HOUR && this.r() < 0.4; if (cured || on.length) { this.w.say(c, this.one(cured ? CURED : PEOPLE[this.one(on)]).replaceAll('{v}', x.b.nm), cured ? 'glad' : on.includes('prank') ? 'joke' : this.r() < 0.5 ? 'angry' : 'panic'); return } }
    if (L.now < 2e6) return; const top: [number, number, number][] = []; for (let c = 0; c < C; c++) for (let k = 0; k < S; k++) if (L.loss[c * S + k] > 0.06) top.push([c, k, Math.sqrt(L.usd[c * S + k] + 1)]); if (!top.length) return
    let q = this.r() * top.reduce((a, x) => a + x[2], 0); const [c, k] = top.find(x => (q -= x[2]) < 0) ?? top[0], sec = SECS[k], p = where(c), put = (x: string) => x.replace('{P}', cap(p)).replace('{p}', p); this.w.say(c, put(this.one(LIFE[sec])), this.r() < 0.5 ? 'angry' : 'joke')
    const key = `${c}${sec}`; if (L.loss[c * S + k] > 0.18 && L.usd[c * S + k] > 3e5 && t - (this.secSaid.get(key) ?? 0) > 20 * HOUR) { this.secSaid.set(key, t); const [h, y] = SECNEWS[sec]; this.w.news(put(h), `${y} Потери: около ${usd(L.usd[c * S + k])} в час.`, LAND[c].lat, LAND[c].lon, 2) }
  }

  // ---------------------------------------------------------------- blows at services
  /** Devices of the player's viruses that obey right now. */
  army(i = '') { let n = 0; for (const x of this.s.list) if (x.by < 0 && (!i || x.i === i) && isOn(x, 'army') && !x.hush && !x.kill) n += sums(x).i; return n }
  strike(o: { sec: Sec; ccs: string[]; kind: AttackKind; pow: number; hide: number; army: string }): string {
    const t = this.s.t, ccs = o.ccs.filter(c => IX.has(c)); if (!ccs.length) return ''; const r = this.r(), bots = o.army ? this.army(o.army) : 0, people = ccs.reduce((a, c) => a + LAND[IX.get(c)!].pop * (E[c][4] / 100) * 0.2, 0), atk = lasting(makeAtk(o.kind, r, {}, people, [], -1), o.pow), plan = guardPlan(o.kind, atk.d, r, o.hide, this.s.heat)
    atk.me = 1; atk.own = { nm: '', pow: o.pow, hide: o.hide, army: o.army, bots, plan }; atk.duty = plan[plan.length - 1][1] + HOUR; const x: Op = { i: `o${this.s.n++}`, sec: o.sec, ccs, kind: o.kind, at: t, r, atk, usd: 0, end: 0, stage: 0, log: [{ t, text: ATK[o.kind].texts[0] }] }; this.s.ops.push(x); return x.i
  }
  /** Share of the sector that the blow stops at a moment. */
  force(o: Op, t: number) { const c = courseOf(o), own = o.atk.own!, flood = o.kind === 'ddos', arm = flood && own.bots ? 1 + Math.min(0.8, Math.max(0, Math.log10(own.bots / 1e4)) * 0.2) : 1; return Math.min(0.95, valueAt(c, c.harm, t) * [0.3, 0.5, 0.75][own.pow - 1] * arm) }
  order(i: string, k: 'more' | 'swap' | 'leave'): string {
    const o = this.s.ops.find(x => x.i === i), t = this.s.t, w = o?.atk.own; if (!o || !w || o.end) return 'Атака закончилась'; if (t >= courseOf(o).over) return 'Защитники уже закрыли дверь'; if (w[k]) return 'Уже сделано'; if (k === 'swap' && !Object.keys(o.atk.acts).some(a => ATK[o.kind].acts[a as Defence]?.e === 'damp')) return 'Пока вас ничто не сдерживает'
    w[k] = t; if (k === 'more') for (const p of w.plan) if (o.at + p[1] > t) p[1] = Math.round(t - o.at + (o.at + p[1] - t) * 0.6); o.log.push({ t, text: { more: 'Вы бросили в атаку все силы', swap: 'Вы сменили приём, щит помогает хуже', leave: 'Вы уходите и заметаете следы' }[k] }); this.now(); return ''
  }
  private settle(o: Op) {
    if (o.end) return; const t = this.s.t, d = ATK[o.kind], w = o.atk.own!; if (!w.leave) for (const [a, ms] of w.plan) if (t >= o.at + ms && !o.atk.acts[a] && o.at + ms < courseOf(o).over) { o.atk.acts[a] = o.at + ms; o.log.push({ t: o.at + ms, text: `Защитники: ${DEFENCE_NAME[a].toLowerCase()}` }) }
    const c = courseOf(o), k = stageAt(c, t); while (o.stage < k) { o.stage++; const at = c.stage.find(x => x[1] === o.stage); if (at) o.log.push({ t: at[0], text: o.stage < 4 ? d.texts[o.stage] : c.heal ? 'Вас выгнали, испорченное чинят' : 'Атака закончилась' }) }
    if (t >= c.found && !w.caught) { w.caught = true; o.log.push({ t: c.found, text: 'Защитники вышли на ваш след' }); this.caught() } if (t >= c.end) { o.end = c.end; o.log.push({ t: c.end, text: 'Всё восстановили' }) } if (o.log.length > 1) o.log.sort((a, b) => a.t - b.t)
  }
  caught() { this.s.heat = Math.min(1, this.s.heat + 0.3); this.w.toast('Защитники вышли на ваш след. Теперь они отвечают быстрее', 'bad') }

  // ---------------------------------------------------------------- the near future, for the notifications
  ahead(until: number): { i: string; nm: string; t: number; k: Told['k']; n: number; cum: number; at: number }[] {
    const out: ReturnType<Lab['ahead']> = []; for (const x of this.mine()) { const y = structuredClone(x); advance(y, Math.min(until, x.t + 3 * DAY), { ...CALM, off: this.w.A.off }, e => { if ((e.k === 'n' && e.n! < 1e6) || e.k === 'patch') return; out.push({ i: x.i, nm: x.b.nm, t: e.t, k: e.k, n: e.n ?? 0, cum: y.cum, at: LAND.reduce((b, _, c) => (y.C[c] > y.C[b] ? c : b), 0) }) }) } return out.sort((a, b) => a.t - b.t)
  }
  /** Shorter numbers for the save: nobody misses a thousandth of a device. */
  trim() { const f = (l: number[]) => { for (let i = 0; i < l.length; i++) l[i] = l[i] > 100 ? Math.round(l[i]) : l[i] < 0.01 ? 0 : Math.round(l[i] * 100) / 100 }; for (const x of this.s.list) { f(x.I); f(x.P); f(x.D); f(x.C) } for (const k in this.s.dry) this.s.dry[k] = this.s.dry[k].map(v => Math.round(v * 1000) / 1000); for (const b of this.s.bill) b.sec = b.sec.map(v => Math.round(v)) }
}
