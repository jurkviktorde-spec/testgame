import { describe, expect, it } from 'vitest'
import data from '../src/data/world.json'
import { shiftWorld } from '../src/sim/clock'
import { buildNotes } from '../src/sim/notify'
import { DEFAULTS } from '../src/sim/settings'
import { newGame, Sim } from '../src/sim/sim'
import type { WorldData } from '../src/sim/types'
import { attachFon, fonApi as A, fonTick, fonTracks, takeFon, useFon } from '../src/worker/fon'

const W = data as unknown as WorldData, T0 = Date.UTC(2026, 11, 28, 9), D = 86400000
const start = (ready = true) => { const s = newGame(7, T0, 'x', true); s.freq = 'off'; s.atkFreq = 'off'; const sim = new Sim(W, s); sim.flow(); sim.updateNet(); attachFon(sim); if (ready) A.fonCreate({ nm: 'Рысь', col: '#fff', sign: 1, os: 'Небо', hq: 'DE', ready: true }); return sim }
const settle = async () => { for (let i = 0; i < 600 && !A.fonInfo().ready; i++) { fonTick(); await new Promise(r => setTimeout(r, 95)) } expect(A.fonInfo().ready).toBe(true) }
describe('phone maker inside the game', () => {
  it('goes on after the game was closed for ten days', async () => {
    let sim = start(); A.fonSteps(A.fonInfo().upds[0].i, A.fonRegions().flatMap(r => r.ccs), true); sim.s.savedAt = sim.s.time; const copy = JSON.parse(JSON.stringify(sim.s)); sim = new Sim(W, copy); sim.flow(); sim.updateNet(); sim.resume(T0 + 10 * D, []); attachFon(sim); await settle(); const i = A.fonInfo(); expect(i.t).toBeGreaterThan(T0 + 9.9 * D); expect(i.ev.length).toBeGreaterThan(5); expect(i.sold).toBeGreaterThan(3e5)
  }, 60000)
  it('every cut gives the same total and the update page agrees with it', () => {
    start(); const u = A.fonInfo().upds.find(x => x.state === 'ready')!, all = A.fonInfo().now.fleet; for (const by of ['region', 'country', 'model', 'version'] as const) expect(Math.abs(A.fonCut(by).list.reduce((a, x) => a + x.n, 0) / all - 1)).toBeLessThan(1e-6)
    const p = A.fonUpd(u.i)!; expect(p.have).toBe(0); expect(p.regs.reduce((a, r) => a + r.want, 0) / p.want).toBeCloseTo(1, 6); expect(p.models.reduce((a, r) => a + r.want, 0) / p.want).toBeCloseTo(1, 6)
  })
  it('a break of the internet stops updates of that country', () => { const sim = start(), c = sim.w.data.countries.findIndex(x => x.cc === 'DE'); sim.offline[c] = sim.demand[c]; A.fonRoll(A.fonInfo().upds[0].i, ['DE', 'FR'], 1); sim.s.time += 60000; for (let i = 0; i < 3; i++) { sim.s.time += 300000; const n = performance.now(); while (performance.now() - n < 95); fonTick() } const l = A.fonUpd(A.fonInfo().upds[0].i)!.regs[0].list; expect(l.find(x => x.cc === 'DE')!.have).toBe(0); expect(l.find(x => x.cc === 'FR')!.have).toBeGreaterThan(100) })
  it('tells Android about trouble with the number of phones, a press repairs', () => {
    const sim = start(), set = { ...DEFAULTS.notify, on: true, quiet: false, onlyBig: false }, p = buildNotes(sim, sim.plan(sim.s.time), set, sim.s.time, fonTracks), mine = p.tracks.filter(t => t.id.startsWith('fon')); expect(mine.length).toBeGreaterThan(0); for (const t of mine) { expect(t.phones).toBe(1); expect(t.title.startsWith('Рысь')).toBe(true); expect(t.stages.length).toBeGreaterThan(1); expect(t.duty).toBeGreaterThan(t.at) } expect(p.notes.some(n => n.tracks.some(k => p.tracks[k].id.startsWith('fon')))).toBe(true)
    const c = sim.s.fon!.plan[0]; expect(takeFon([{ id: c.i, at: c.at + 60000, act: 'fix' }, { id: 'i1', at: 1 }]).length).toBe(1); sim.s.fon!.t = c.at + 120000; useFon(); expect(c.start).toBe(c.at + 60000)
  })
  it('the clock can be moved without changing distances', () => { const sim = start(), f = sim.s.fon!, a = sim.s.time - f.t, n = f.nextC - f.t; shiftWorld(sim.s, null, 5 * D); expect(sim.s.time - f.t).toBe(a); expect(f.nextC - f.t).toBe(n) })
  it('old saves without phones work, and the brand can be closed and made again', () => { const sim = start(false); expect(A.fonInfo().on).toBe(false); expect(fonTracks(T0 + 30 * D, 0)).toEqual([]); delete sim.s.fon; attachFon(sim); expect(A.fonInfo().on).toBe(false); A.fonCreate({ nm: 'А', col: '#fff', sign: 1, os: 'Б', hq: 'RU', ready: false }); expect(A.fonInfo().lands).toBe(1); A.fonClose(); expect(A.fonInfo().on).toBe(false) })
})
