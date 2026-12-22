import { describe, expect, test } from 'vitest'
import { ACHIEVEMENTS } from '../src/sim/achievements'
import { SCENARIOS } from '../src/sim/scenarios'
import { H, M, play, sim } from './helpers'

describe('сценарии и достижения', () => {
  test('их достаточно', () => { expect(SCENARIOS.length).toBeGreaterThanOrEqual(12); expect(new Set(ACHIEVEMENTS.map(a => a.id)).size).toBe(ACHIEVEMENTS.length) })
  test.each(SCENARIOS.map(x => [x.id, x] as const))('сценарий %s проходится и проигрывается без действий', (_, d) => {
    const start = Date.UTC(2026, 5, 12, d.hour), a = sim(5, start, false); a.startScenario(d.id)
    for (let i = 0; i < 2500 && !a.s.scenario!.done; i++) {
      for (const x of a.s.incidents) if (a.s.time - x.at > 2 * M) { a.fix(x.id); a.detour(x.id) }
      if (d.id === 'island' && i === 5) a.buildSats('Помощь')
      if (d.id === 'africa') { if (i === 5) { a.buildDc('A', 'Лагос', 'NG', 6.5, 3.4, 1000); a.buildDc('B', 'Найроби', 'KE', -1.3, 36.8, 1000); a.buildCable('C', { s: 1 }, { s: 5 }, [0, 0, 100, 100], 900) } if (i > 5 && !a.skip && a.s.jobs[0]) a.startSkip('job', a.s.jobs[0].id) }
      a.tick(200)
    }
    expect(a.s.scenario!.done, `${a.s.scenario!.goal}`).toBe('win'); expect(a.s.scenario!.stars).toBeGreaterThanOrEqual(2)
    const b = sim(5, start, false); b.startScenario(d.id); play(b, d.limit * H + M, 600, d.limit > 100 ? 1e6 : 200); expect(b.s.scenario!.done).toBe('lose')
  })
})
