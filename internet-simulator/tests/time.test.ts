import { describe, expect, test } from 'vitest'
import { repairEnd } from '../src/sim/repair'
import { D, H, load, play, quiet, sim, T0 } from './helpers'

describe('реальное время ремонта: скорость не важна', () => {
  test('ремонт заканчивается в одно и то же время на любой скорости, при перемотке и при закрытой игре', () => {
    for (const [kind, target] of [['anchor', 'cable:marea'], ['disk', 'cloud:aws:eu-central-1'], ['ddos', 'ix:ix:ams-ix']] as const) {
      const base = quiet(8); base.trigger(kind, target); const id = base.s.incidents[0].id; base.fix(id); const json = JSON.stringify(base.s), end = repairEnd(base.s.incidents[0]), done = (s: typeof base) => s.s.history.find(h => h.id === id)!.end
      const a = load(json); play(a, end - T0 + H, 600, kind === 'anchor' ? 20000 : 1000); expect(done(a)).toBe(end)
      const b = load(json); b.startSkip('inc', id); let n = 0; while (b.skip && n++ < 1000) b.tick(100); expect(done(b)).toBe(end); expect(b.s.time).toBe(end); expect(n).toBeLessThan(300)
      const c = load(json); c.plan(T0); const d = load(JSON.stringify(c.s)); d.resume(T0 + (end - T0) + H, []); expect(done(d)).toBe(end)
      if (kind === 'ddos') { const e = load(json); play(e, end - T0 + 5000, 60, 1000); expect(done(e)).toBe(end) }
      const eff = [a, b, d].map(x => x.s.journal.find(j => j.i === id)!.eff); for (const v of eff) expect(Math.abs(v - eff[0])).toBeLessThan(5)
    }
  })
})
describe('состояние', () => {
  test('сохранение и загрузка', () => { const s = quiet(); s.trigger('fire', 'cloud:ovh:sbg'); s.fix(s.s.incidents[0].id); play(s, H); s.level('cloud:ovh:sbg', 'cool'); const json = JSON.stringify(s.s), t = load(json); expect(JSON.stringify(t.s)).toBe(json); play(s, 9 * H); play(t, 9 * H); expect(t.ns('cloud:ovh:sbg').cool).toBe(1); expect(t.s.time).toBe(s.s.time); expect(Math.abs(t.online / s.online - 1)).toBeLessThan(0.001); expect(t.s.incidents[0].stage).toBe(s.s.incidents[0].stage) })
  test('случайные события выключены', () => { const s = quiet(); play(s, 5 * D, 600, 1000); expect(s.s.stats.total).toBe(0) })
  test('частота сбоев близка к выбранной', () => { const s = sim(9); s.s.stats.total = 20; s.setFreq('real'); s.startSkip('next'); let n = 0; while (s.s.time < T0 + 20 * D && n++ < 4000) { if (!s.skip) s.startSkip('next'); s.tick(100) } const perDay = (s.s.stats.total - 20) / ((s.s.time - T0) / D); expect(perDay).toBeGreaterThan(3); expect(perDay).toBeLessThan(7) })
})
