import { describe, expect, test } from 'vitest'
import { ACHIEVEMENTS } from '../src/sim/achievements'
import { SCENARIOS } from '../src/sim/scenarios'
import { M, sim } from './helpers'

const CITIES: [number, number][] = [[6.5, 3.4], [-1.3, 36.8], [30, 31.2], [-26.2, 28], [33.6, -7.6], [5.6, -0.2], [9, 38.7], [36.8, 10.2]]
describe('сценарии и достижения', () => {
  test('их достаточно, каждый укладывается в 5–20 минут', () => { expect(SCENARIOS.length).toBeGreaterThanOrEqual(12); for (const d of SCENARIOS) { expect(d.limit).toBeGreaterThanOrEqual(5); expect(d.limit).toBeLessThanOrEqual(20); expect(d.script.every(x => x.at < d.limit - 5 || d.id === 'final')).toBe(true) } expect(new Set(ACHIEVEMENTS.map(a => a.id)).size).toBe(ACHIEVEMENTS.length) })
  test.each(SCENARIOS.flatMap(x => [4, 18].map(h => [x.id, h, x] as const)))('сценарий %s в %i:00 проходится за минуты и проигрывается без действий', (_, h, d) => {
    const start = Date.UTC(2026, 5, 12, h), a = sim(5, start, false); a.startScenario(d.id); let n = 0
    while (!a.s.scenario!.done && a.s.time - start < 25 * M) {
      for (const x of a.s.incidents) if (a.s.time - x.at > 25000) { if (!x.start) { if (x.kind === 'ransom') a.defend(x.id, 'isolate'); else a.fix(x.id) } if (!x.by && !x.atk) a.detour(x.id) } // человек замечает и нажимает за полминуты
      const t = a.s.time - start; if (d.id === 'island') { if (n === 0 && t > M) { a.buildSats('Помощь'); n++ } if (n === 1 && t > 2 * M) { a.place({ preset: 'sites', size: 1, lat: -21.13, lon: -175.2 }); n++ } }
      if (d.id === 'africa' && n < 8 && t > (n + 1) * 25000) { const [lat, lon] = CITIES[n++]; a.place({ preset: 'sites', size: 2, lat, lon }) }
      a.tick(2000)
    }
    const r = a.s.scenario!; expect(r.done, `${r.goal} ${a.s.incidents.map(i => i.kind)}`).toBe('win'); expect(r.stars).toBeGreaterThanOrEqual(2); if (d.id !== 'final') expect(a.s.time - start).toBeLessThan((d.limit - 1) * M)
    const b = sim(5, start, false); b.startScenario(d.id); while (!b.s.scenario!.done && b.s.time - start < 25 * M) b.tick(10000); expect(b.s.scenario!.done).toBe('lose')
  })
})
