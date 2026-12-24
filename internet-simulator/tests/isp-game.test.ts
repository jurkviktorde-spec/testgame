import { readFile } from 'node:fs/promises'
import { beforeAll, describe, expect, it } from 'vitest'
import data from '../src/data/world.json'
import { shiftWorld } from '../src/sim/clock'
import { buildNotes } from '../src/sim/notify'
import { DEFAULTS } from '../src/sim/settings'
import { newGame, Sim } from '../src/sim/sim'
import type { WorldData } from '../src/sim/types'
import { attach, ispApi as A, ispTick, ispTracks, setLoader, takeActions } from '../src/worker/isp'
import { loader } from './isp-helpers'

const W = data as unknown as WorldData, T0 = Date.UTC(2026, 11, 28, 9), H = 3600000, D = 24 * H
const start = () => { const s = newGame(7, T0, 'x', true); s.freq = 'off'; s.atkFreq = 'off'; const sim = new Sim(W, s); sim.flow(); sim.updateNet(); return sim }
const settle = async () => { for (let i = 0; i < 400; i++) { await new Promise(r => setTimeout(r, 4)); ispTick(); if (A.ispInfo().ready) { await new Promise(r => setTimeout(r, 95)); ispTick(); if (A.ispInfo().ready) return } await new Promise(r => setTimeout(r, 90)) } throw new Error('not ready') }
let sim: Sim, b = 0
beforeAll(async () => { setLoader(loader); sim = start(); attach(sim); const t = (await A.ispTowns('DE', 'Потсдам'))[0]; b = await A.ispCreate({ nm: 'Маяк', col: '#fff', sign: 1, mob: true, home: true, cc: 'DE', town: t }) })
describe('provider inside the game', () => {
  it('goes on after the game was closed for ten days', async () => {
    sim.s.savedAt = sim.s.time; const copy = JSON.parse(JSON.stringify(sim.s)); sim = new Sim(W, copy); sim.flow(); sim.updateNet(); sim.resume(T0 + 10 * D, []); attach(sim); await settle(); const l = A.ispLand(b, 'DE'); expect(l.t).toBeGreaterThan(T0 + 10 * D - 10 * 60000); expect(l.now.all).toBeGreaterThan(300); expect(l.ev.length).toBeGreaterThan(5)
  })
  it('every slice gives the same total, also by towns', async () => { const all = A.ispLand(b, 'DE').now.all; for (const by of ['region', 'city', 'tariff', 'group'] as const) { const c = await A.ispCut(b, 'DE', by); expect(Math.abs(c.list.reduce((a, x) => a + x.n, 0) - all) / all).toBeLessThan(0.01) } })
  it('shows a forecast before the price is changed and does not touch the network', () => { const l = A.ispTariffs(b, 'DE').list.find(x => x.t.k === 'm')!, was = JSON.stringify(sim.s.isp!.brands[0].lands[0].subs), up = A.ispForecast(b, 'DE', { ...l.t, pr: l.t.pr * 1.6 }, false), down = A.ispForecast(b, 'DE', { ...l.t, pr: l.t.pr * 0.6 }, false); expect(up.will.gone).toBeGreaterThan(up.was.gone); expect(up.will.come).toBeLessThan(up.was.come); expect(down.will.come).toBeGreaterThan(down.was.come); expect(JSON.stringify(sim.s.isp!.brands[0].lands[0].subs)).toBe(was) })
  it('tells Android about faults with the number of towers, and a press repairs', async () => {
    const set = { ...DEFAULTS.notify, on: true, quiet: false, onlyBig: false }, p = buildNotes(sim, sim.plan(sim.s.time), set, sim.s.time, ispTracks), mine = p.tracks.filter(t => t.id.startsWith('isp')); expect(mine.length).toBeGreaterThan(0); expect(mine.every(t => t.towers! >= 0 && t.stages.length === 4 && t.title.startsWith('Маяк'))).toBe(true); for (const n of p.notes) for (const k of n.tracks) expect(p.tracks[k]).toBeTruthy(); expect(p.notes.every((n, i) => !i || n.at >= p.notes[i - 1].at)).toBe(true)
    const f = sim.s.isp!.brands[0].lands[0].plan[0]; expect(takeActions([{ id: f.i, at: f.at + 60000, act: 'fix' }, { id: 'i1', at: 1 }]).length).toBe(1); expect(f.start).toBe(f.at + 60000)
  })
  it('a break in the world hurts the customers of the provider too', () => { const c = sim.w.data.countries.findIndex(x => x.cc === 'DE'), was = A.ispLand(b, 'DE').now.upNow; sim.offline[c] = sim.demand[c] * 0.6; A.ispSet(b, 'DE', {}); expect(A.ispLand(b, 'DE').now.upNow).toBeLessThan(was * 0.7); sim.offline[c] = 0; A.ispSet(b, 'DE', {}) })
  it('the clock can be moved without changing distances', () => { const l = sim.s.isp!.brands[0].lands[0], d = sim.s.time - l.at, n = l.nextF - sim.s.time; shiftWorld(sim.s, null, 5 * D); expect(sim.s.time - l.at).toBe(d); expect(l.nextF - sim.s.time).toBe(n); expect(sim.s.isp!.t - sim.s.time).toBeLessThan(1) })
  it('a temporary tower helps at a festival', async () => { const l = sim.s.isp!.brands[0].lands[0], s = l.st[0]; l.crowds.push({ i: 9999, nm: 'Концерт', kind: 'fest', a: s.a + 0.003, o: s.o, n: 60000, from: sim.s.isp!.t - H, to: sim.s.isp!.t + 5 * H }); A.ispSet(b, 'DE', {}); const before = A.ispStation(b, 'DE', s.i)!.load; const at = A.ispCow(b, 'DE', 9999)!; expect(at - sim.s.isp!.t).toBeLessThan(H * 1.1); sim.s.isp!.brands[0].lands[0].st.at(-1)!.at = sim.s.isp!.t; A.ispEdit(b, 'DE', l.st.at(-1)!.i, {}); expect(A.ispStation(b, 'DE', s.i)!.load).toBeLessThan(before) })
  it('old saves without a provider still work', () => { const s = start(); delete s.s.isp; attach(s); expect(A.ispInfo().brands).toEqual([]) })
  it('a start in very different countries', async () => { for (const [cc, mob, home] of [['US', true, false], ['IN', true, true], ['NG', true, false], ['JP', false, true], ['IS', true, true]] as const) { const s = start(); attach(s); const t = (await A.ispTowns(cc))[2], i = await A.ispCreate({ nm: 'A', col: '', sign: 0, mob, home, cc, town: t }); for (let k = 0; k < 6; k++) { s.s.time += 5 * 60000; await new Promise(r => setTimeout(r, 95)); ispTick() } const n = A.ispLand(i, cc).now; console.log(cc, t.nm, n.all.toFixed(1), n.adds.toFixed(0)); expect(n.all).toBeGreaterThan(0.5) } })
  it('operators of all countries are ready for the screens', async () => { const c = A.ispCountries(); expect(c.length).toBeGreaterThan(200); expect(c.filter(x => x.full).length).toBeGreaterThanOrEqual(60); expect(c.filter(x => x.chk).length).toBeGreaterThanOrEqual(20); const ops = JSON.parse(await readFile(new URL('../src/data/operators.json', import.meta.url), 'utf8')); expect(ops.c.DE.mob.map((m: { n: string }) => m.n)).toEqual(expect.arrayContaining(['Telekom', 'Vodafone', 'O2', '1&1'])) })
})
