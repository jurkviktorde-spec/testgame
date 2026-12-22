import { describe, expect, test } from 'vitest'
import { KINDS } from '../src/sim/kinds'
import { forecast, repairEnd } from '../src/sim/repair'
import { isWater } from '../src/sim/searoute'
import type { IncidentKind } from '../src/sim/types'
import { cable, D, H, M, play, quiet, sim, T0 } from './helpers'

const kinds = Object.keys(KINDS).filter(k => k !== 'off' && k !== 'overload') as IncidentKind[]
describe('реальное время ремонта', () => {
  test.each(kinds)('%s: 120 ремонтов попадают в заданный диапазон', kind => {
    const s = quiet(5), [lo, hi] = KINDS[kind].hours, all: number[] = []
    for (let k = 0; k < 120; k++) { s.s.time = T0 + k * 3 * D; const i = s.trigger(kind)!; const ms = KINDS[kind].methods.map(m => s.stagesFor(i, m, 1 + (k % 3)).stages.reduce((a, x) => a + x.ms, 0)); for (const v of ms) { expect(v).toBeGreaterThanOrEqual(lo * H * 0.999); expect(v).toBeLessThanOrEqual(hi * H * 1.001) } all.push(ms[0]); s.s.incidents = [] }
    expect(Math.max(...all) / Math.min(...all)).toBeGreaterThan(1.3)
  })
  test('судно выходит из порта и идёт по морю с реальной скоростью', () => {
    const s = quiet(); for (const name of ['MAREA', '2Africa', 'FASTER', 'SEA-ME-WE 5', 'Tonga Cable']) {
      const c = cable(s, name); if (!c) continue; const i = s.trigger('anchor', c.id, 0)!, r = i.route!; expect(r.kind).toBe('ship'); const sail = i.stages.find(x => x.id === 'sail')!.ms / H; expect(r.km / sail).toBeLessThan(23)
      let land = 0, all = 0; for (let k = 2; k < r.p.length - 2; k += 2) for (let f = 0; f < 1; f += 0.1) { all++; if (!isWater(r.p[k - 2] + (r.p[k] - r.p[k - 2]) * f, r.p[k - 1] + (r.p[k + 1] - r.p[k - 1]) * f)) land++ } expect(land).toBeLessThanOrEqual(Math.max(8, all * 0.12))
      expect(i.stages.map(x => x.id)).toEqual(['locate', 'load', 'sail', 'weather', 'lift', 'splice', 'test', 'on'])
    }
  })
  test('люди возвращаются через обход за минуты, а ремонт идёт дальше', () => {
    const s = quiet(), i = s.trigger('anchor', 'cable:marea')!; expect(i.impact.people).toBeGreaterThan(50000); expect(Math.abs(s.totalOffline - i.impact.people)).toBeLessThan(1); expect(s.serversDown).toBe(i.impact.servers)
    s.fix(i.id); s.detour(i.id); play(s, 40 * M, 60); expect(s.loss(i)).toBeLessThan(0.15); expect(s.serversDown).toBe(i.impact.servers); expect(s.s.incidents.length).toBe(1); expect(s.net.last!.flow[s.w.cableEdges[s.w.cableIdx.get('cable:marea')!][0]]).toBe(0)
    play(s, repairEnd(i) - s.s.time + 1000, 600, 20000); expect(s.s.incidents.length).toBe(0); expect(s.totalOffline).toBe(0); const h = s.s.history[0]; expect(h.stars).toBe(3); expect(h.people).toBe(i.impact.people); expect(h.backMs).toBeLessThan(H); expect(h.repairMs).toBeGreaterThanOrEqual(7 * D); expect(s.s.stats.rep.anchor[0]).toBe(1)
  })
  test('дежурные начинают позже игрока и чинят с той же скоростью', () => { const s = quiet(), i = s.trigger('power', 'cloud:aws:eu-central-1')!, dur = i.stages.reduce((a, x) => a + x.ms, 0); play(s, i.duty + dur + M, 600); const h = s.s.history[0]; expect(h.end - h.at).toBe(i.duty + dur); expect(h.byPlayer).toBe(false); expect(h.stars).toBe(1) })
  test('прогноз меняется с понятной причиной и сходится к концу', () => {
    let why = 0; for (let k = 0; k < 40; k++) { const s = quiet(k), i = s.trigger(k % 2 ? 'anchor' : 'update')!; s.fix(i.id); const end = repairEnd(i); let last = Infinity; for (let f = 0; f < 1; f += 0.01) { const q = forecast(i, i.start + (end - i.start) * f)!; if (q.why) why++; expect(q.left).toBeGreaterThan(0); expect(q.progress).toBeGreaterThanOrEqual(0); expect(q.progress).toBeLessThanOrEqual(1); last = q.left } expect(last).toBeLessThan((end - i.start) * 0.08) } expect(why).toBeGreaterThan(50)
  })
  test('дополнительная бригада ускоряет работу, но не дорогу', () => { const s = quiet(), i = s.trigger('anchor', 'cable:marea')!; s.fix(i.id); const a = repairEnd(i), sail = i.stages.find(x => x.id === 'sail')!.ms; s.moreCrews(i.id); s.moreCrews(i.id); s.moreCrews(i.id); expect(i.crews).toBe(3); expect(repairEnd(i)).toBeLessThanOrEqual(a); expect(repairEnd(i) - i.start).toBeGreaterThanOrEqual(7 * D * 0.99); expect(i.stages.find(x => x.id === 'sail')!.ms).toBe(sail) })
  test('перемотка не теряет новые сбои и ничего не ломает', () => {
    const s = sim(4), i = s.trigger('anchor', 'cable:marea')!; s.fix(i.id); const before = s.s.stats.total, t = s.s.time; s.startSkip('inc', i.id); let n = 0; while (s.skip && n++ < 1000) s.tick(100)
    const days = (s.s.time - t) / D; expect(days).toBeGreaterThan(6); expect(s.s.stats.total - before).toBeGreaterThan(days * 2); expect(s.s.stats.total).toBe(s.s.history.length + s.s.incidents.length); expect(s.s.history.some(h => h.id === i.id)).toBe(true); expect(Number.isFinite(s.online)).toBe(true)
  })
  test('стройка: дата-центр 1–3 года, кабель 2–4 года, спутники', () => {
    const s = quiet(); s.buildDc('Мой ЦОД', 'Осло', 'NO', 59.9, 10.7, 50000); s.buildCable('Мой', { s: 1 }, { s: 5 }, [0, 0, 100, 100], 900); s.buildSats('Звезда'); const y = (k: string) => { const j = s.s.jobs.find(x => x.kind === k)!; return (j.end - j.at) / (365 * D) }
    expect(y('dc')).toBeGreaterThanOrEqual(1); expect(y('dc')).toBeLessThanOrEqual(3); expect(y('cable')).toBeGreaterThanOrEqual(2); expect(y('cable')).toBeLessThanOrEqual(4); let n = 0; for (const k of ['sats', 'dc', 'cable']) { const j = s.s.jobs.find(x => x.kind === k); if (!j) continue; s.startSkip('job', j.id); while (s.skip && n++ < 3000) s.tick(100) } expect(s.s.jobs.length).toBe(0); expect(s.s.stats.built).toBe(3); expect(s.w.nodes.some(q => q.name === 'Мой ЦОД')).toBe(true); expect(n).toBeLessThan(900)
  })
})
