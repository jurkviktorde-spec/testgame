import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { BLANK, HAVE, IX, LAND, RECIPES, SECS, WAYS } from '../src/lab/data'
import { secAt } from '../src/lab/life'
import { advance, CALM, DAY, forecast, HOUR, MIN, newStrain } from '../src/lab/virus'
import { DEFAULTS } from '../src/sim/settings'
import type { GameState } from '../src/sim/types'
import { api, snap, tick } from '../src/worker/host'
import { labFor } from '../src/worker/lab'

const T = Date.UTC(2026, 11, 28, 9), S = SECS.length, set = { ...DEFAULTS.notify, on: true, quiet: false, onlyBig: false }
const start = (state: string | null = null, now = T) => api.start({ slot: 't', state, now, actions: [], name: 'Проверка' })
const go = (ms: number, step = 60000) => { for (let t = 0; t < ms; t += step) tick(Math.min(step, ms - t)) }
const read = (s: string): GameState => JSON.parse(s)

describe('вирусы', () => {
  it('рецепты дают разумные вспышки, устройств не становится больше, чем есть', () => {
    for (const { b } of RECIPES) {
      const f = forecast(b, T, 7); expect(f.peak, b.nm).toBeGreaterThan(1e6); expect(f.peak, b.nm).toBeLessThan(8e8); expect(f.found, b.nm).toBeGreaterThan(0); expect(f.usd).toBeGreaterThan(0)
    }
    const s = newStrain(RECIPES[0].b, 'x', T, -1, 0.4); advance(s, T + 2 * DAY, CALM); for (let c = 0; c < LAND.length; c++) for (let k = 0; k < 5; k++) { const e = c * 5 + k; expect(s.I[e]).toBeGreaterThanOrEqual(0); expect(s.I[e] + s.P[e] + s.D[e]).toBeLessThanOrEqual(HAVE[c][k] * 1.01 + 1) }
    expect(Math.abs(s.C.reduce((a, b) => a + b, 0) - s.cum) / s.cum).toBeLessThan(1e-6); expect(Math.abs(s.dev.reduce((a, b) => a + b, 0) - s.cum) / s.cum).toBeLessThan(1e-6)
  })
  it('каждый путь заражения работает и отличается', () => { const n = WAYS.map(w => forecast({ ...BLANK, nm: w, ways: [w], aims: [0, 1, 2, 3, 4], wave: 2, hide: 2 }, T, 3).all); for (const x of n) expect(x).toBeGreaterThan(50000); expect(new Set(n.map(Math.round)).size).toBe(WAYS.length) }, 60000)
  it('маскировка откладывает обнаружение, шифрование откладывает лекарство', () => { const b = RECIPES[0].b, at = (x: Partial<typeof b>) => { const s = newStrain({ ...b, ...x }, 'x', T, -1, 0.4); while (!s.found) advance(s, s.t + 10 * MIN, CALM); return [s.found - T, s.sig - s.found] }; expect(at({ hide: 4 })[0]).toBeGreaterThan(at({ hide: 0 })[0] * 1.5); expect(at({ tricks: ['crypt'] })[1]).toBeGreaterThan(at({ tricks: [] })[1] * 1.3) })
})

describe('мир с вирусами', () => {
  beforeAll(async () => { await start(); api.world({ atk: 'off', freq: 'off', events: false }) })
  it('вирус игрока выходит, растёт, виден на картах и графиках', () => {
    const r = api.labRelease({ ...RECIPES[2].b, start: ['DE'] }); expect(r.no).toBe(''); go(8 * HOUR, 5 * MIN); const x = api.labStrain(r.i)!; expect(x.cum).toBeGreaterThan(1e6); expect(x.d).toBeGreaterThan(1e5); expect(x.usd).toBeGreaterThan(1e8); expect(Object.keys(api.labMap('inf').o).length).toBeGreaterThan(100)
    expect(api.labSeries([r.i], [0, 1, 3], 6 * HOUR).lines.every(l => l.p.length > 10)).toBe(true); expect(api.labCuts(r.i, 'region').reduce((a, q) => a + q.cum, 0) / x.cum).toBeCloseTo(1, 3); expect(api.labCuts(r.i, 'dev').reduce((a, q) => a + q.cum, 0) / x.cum).toBeCloseTo(1, 3)
    const life = api.labLife(); expect(life.now).toBeGreaterThan(1e7); expect(life.secs.find(s => s.s === 'office')!.h).toBeLessThan(0.999); expect(snap(true).slow!.press.some(a => a.h.includes(x.nm))).toBe(true)
  })
  it('приказы вирусу меняют его ход', () => {
    const r = api.labRelease({ ...RECIPES[1].b, fire: { k: 'now', h: 0 } }); go(3 * HOUR, 5 * MIN); expect(api.labInfo().army).toBeGreaterThan(1000); const a = api.labStrain(r.i)!; api.labAct(r.i, 'hush'); expect(api.labInfo().army).toBe(0); go(HOUR, 5 * MIN); const b = api.labStrain(r.i)!; expect(b.cum).toBeLessThan(a.cum * 1.1); api.labAct(r.i, 'wake'); go(HOUR, 5 * MIN); expect(api.labStrain(r.i)!.cum).toBeGreaterThan(b.cum)
    expect(api.labAct(r.i, 'sow', ['FR'], 50000)).toBe(''); expect(api.labTune(r.i, { ...a.b, acts: ['army', 'jam'], hide: 1 })).toBe(''); expect(api.labStrain(r.i)!.ver).toBe(2); api.labHelp(r.i, 'cure'); expect(api.labStrain(r.i)!.found).toBeGreaterThan(0); api.labAct(r.i, 'kill'); go(4 * DAY, 20 * MIN); expect(api.labStrain(r.i)!.end).toBeGreaterThan(0)
  })
  it('сохранение и загрузка ничего не теряют, отсутствие продолжает вспышку', async () => {
    const r = api.labRelease({ ...RECIPES[0].b, nm: 'Долгий' }); go(HOUR, 5 * MIN); const a = api.labStrain(r.i)!, now = read(api.save({ now: labFor().s.t, set, pause: true }).state).time, s = api.save({ now, set, pause: true }); await start(s.state, now + 10000); expect(Math.abs(api.labStrain(r.i)!.cum / a.cum - 1)).toBeLessThan(0.05)
    const t0 = Date.now(), gone = await start(s.state, now + 30 * DAY); expect(Date.now() - t0).toBeLessThan(40000); expect(gone).not.toBeNull(); const b = api.labStrain(r.i)!; expect(b.cum).toBeGreaterThan(a.cum * 5); expect(b.sig).toBeGreaterThan(0); expect(labFor().s.t).toBeGreaterThan(now + 30 * DAY - 5000); expect(JSON.parse(s.state).lab).toBeTruthy()
  }, 90000)
})

describe('последствия для жизни', () => {
  beforeAll(async () => { await start(); api.world({ atk: 'off', freq: 'off', events: false }); for (const i of [...snap(true).slow!.incidents]) api.fix(i.id); go(10 * MIN) })
  it('страна без интернета теряет деньги, соседи нет, причина названа', () => {
    const c = IX.get('DE')!, k = secAt.pay; api.switch(['c:DE'], false, 'Германия'); go(5 * MIN, 20000); const near = labFor().life.loss[c * S + k]; go(5 * HOUR, 5 * MIN); const L = labFor().life
    expect(L.loss[c * S + k]).toBeGreaterThan(0.6); expect(L.loss[c * S + k]).toBeGreaterThan(near); expect(L.loss[IX.get('BR')! * S + k]).toBeLessThan(0.05); expect(L.loss[c * S + secAt.hosp]).toBeLessThan(L.loss[c * S + k])
    const first = api.labFirst(); expect(first[0].i).toBe('x:c:DE'); expect(first[0].fix).toEqual(['on']); expect(api.labWhy('DE', 'pay')[0].i).toBe('x:c:DE'); expect(api.labCost('x:c:DE')!.usd).toBeGreaterThan(1e8); const sum = first.reduce((a, x) => a + x.usd, 0); expect(sum / L.now).toBeCloseTo(1, 1)
    api.labFix('x:c:DE', 'on'); go(3 * HOUR, 5 * MIN); expect(labFor().life.loss[c * S + k]).toBeLessThan(0.05); expect(api.labBills().find(b => b.i === 'x:c:DE')!.b).toBeGreaterThan(0)
  })
  it('удар по оплате проходит все стадии, защитники отбивают его', () => {
    const p = api.labPlanSec({ sec: 'pay', ccs: ['FR', 'IT'], kind: 'ddos', pow: 3, hide: 0, army: '' }); expect(p.usd).toBeGreaterThan(1e6); const i = api.labStrike({ sec: 'pay', ccs: ['FR', 'IT'], kind: 'ddos', pow: 3, hide: 0, army: '' }); expect(i).toBeTruthy(); let top = 0; for (let q = 0; q < 200; q++) { go(3 * MIN); top = Math.max(top, labFor().life.loss[IX.get('FR')! * S + secAt.pay]) } expect(top).toBeGreaterThan(0.15); const o = api.labOp(i)!; expect(o.end).toBeGreaterThan(0); expect(o.usd).toBeGreaterThan(1e6); expect(o.log.length).toBeGreaterThan(3)
  })
  it('своя атака на объект: приказы, след, конец', () => {
    const t = api.labTarget('p:aws')!; expect(t.kinds.length).toBeGreaterThan(5); expect(api.labPlan({ target: 'p:aws', kind: 'ransom', pow: 2, hide: 1, army: '' })!.people).toBeGreaterThan(1000); const r = api.labAttack({ target: 'p:aws', kind: 'ransom', pow: 2, hide: 1, army: '', nm: 'Проба' }); expect(r.no).toBe(''); expect(api.atk(r.id)!.me).toBe(true); expect(api.labOrder(r.id, 'more')).toBe(''); go(6 * HOUR, 2 * MIN); expect(api.labCost(r.id)!.usd).toBeGreaterThan(1e4); go(8 * DAY, HOUR); expect(snap(true).slow!.incidents.some(x => x.id === r.id)).toBe(false)
  }, 60000)
})

describe('старые миры и часы', () => {
  it('сохранение 1.4 открывается: провайдер и смартфоны исчезли, остальное на месте', async () => {
    const raw = gunzipSync(readFileSync('tests/fixtures/save-1.4.json.gz')).toString(), was = JSON.parse(raw); expect(was.isp && was.fon).toBeTruthy(); const at = Date.UTC(2026, 11, 26, 9), gone = await start(raw, at + 2 * HOUR); expect(gone).not.toBeNull(); const s = snap(true); expect(s.slow!.name).toBe('Мир 1.4'); const o = JSON.parse(api.save({ now: at + 2 * HOUR, set, pause: true }).state); expect(o.isp).toBeUndefined(); expect(o.fon).toBeUndefined(); expect(o.lab.v).toBe(1); expect(o.stats.since).toBe(was.stats.since); expect(o.custom.nodes.length).toBe(was.custom.nodes.length)
  }, 60000)
  it('часы назад: времена вируса едут вместе с миром', async () => {
    await start(); const r = api.labRelease(RECIPES[0].b); go(2 * HOUR, 5 * MIN); const a = api.labStrain(r.i)!, t = labFor().s.t; api.back({ now: t - 5 * DAY, skew: 0, actions: [] }); const b = api.labStrain(r.i)!; expect(b.at).toBe(a.at - 5 * DAY); expect(b.cum).toBeCloseTo(a.cum, 0); expect(b.t).toBeLessThanOrEqual(t - 5 * DAY + 1000)
  })
  it('уведомления рассказывают о вирусах игрока заранее и без кнопок ремонта', async () => {
    await start(); api.labRelease(RECIPES[0].b); go(MIN); const t = labFor().s.t, p = JSON.parse(api.save({ now: t, set, pause: true }).plan) as { tracks: { id: string; info?: 1; at: number; title: string }[]; notes: { tracks: number[] }[] }, l = p.tracks.filter(x => x.info); expect(l.length).toBeGreaterThan(2); expect(l.every(x => x.at > t && x.id.startsWith('lab:'))).toBe(true); expect(l.some(x => x.title.includes('обнаружен'))).toBe(true); expect(p.notes.some(n => n.tracks.some(k => p.tracks[k].info))).toBe(true)
  })
})
