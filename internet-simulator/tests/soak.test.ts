import { expect, test } from 'vitest'
import { Metrics } from '../src/sim/metrics'
import { DAY } from '../src/sim/journal'
import { sim, world } from './helpers'

test('30 игровых дней на 600×: без ошибок, бессмысленных чисел и роста памяти', () => {
  const s = sim(99); s.s.speed = 600; s.s.freq = 'often'; const end = s.s.time + 30 * DAY; let n = 0, max = 0, sizes: number[] = []
  while (s.s.time < end) {
    s.tick(200); n++; if (n % 5) continue
    const on = s.online, r = s.net.last!; expect(Number.isFinite(on)).toBe(true); expect(on).toBeGreaterThan(5e8); expect(on).toBeLessThanOrEqual(s.totalDemand); expect(s.totalOffline).toBeGreaterThanOrEqual(0); expect(s.serversDown).toBeLessThanOrEqual(s.w.totalServers)
    max = Math.max(max, s.s.incidents.length); for (const i of s.s.incidents) { expect(i.progress).toBeGreaterThanOrEqual(0); expect(i.progress).toBeLessThanOrEqual(1) }
    if (n % 200 === 0) { for (const v of r.latency) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(5000) } for (const x of s.w.nodes.slice(0, 60)) { const v = s.view(x.id); expect(v.temp).toBeGreaterThan(5); expect(v.temp).toBeLessThan(110); expect(v.cpu).toBeLessThanOrEqual(1) } }
    if (n % 2000 === 0) sizes.push(JSON.stringify(s.s).length)
    for (const i of s.s.incidents) if (i.mode === 'wait' && i.played > 25) s.fix(i.id)
  }
  expect(s.s.stats.total).toBeGreaterThan(40); expect(max).toBeLessThan(25); expect(s.events.length).toBeLessThanOrEqual(400); expect(Math.max(...sizes)).toBeLessThan(2.5e6)
  const p = s.metrics.series('world', 0, end - 30 * DAY, end); expect(p.length).toBeGreaterThan(25)
}, 180000)
test('год графиков: запись, чтение быстро, экспорт и импорт', () => {
  const ids = [...world.nodes.map(n => n.id), ...world.cables.map(c => c.id)], m = new Metrics(ids), v = new Float32Array(ids.length * 2).fill(100)
  for (let h = 0; h < 366 * 24; h += 4) { v[0] = 100 + 50 * Math.sin(h / 4); m.record(h * 3600000, v, [h, 0, 0, 0]) }
  const t = performance.now(), p = m.series(ids[0], 0, DAY, 366 * DAY); expect(performance.now() - t).toBeLessThan(30); expect(p.length).toBeGreaterThan(300)
  const q = Metrics.import(m.export()).series(ids[0], 0, DAY, 365 * DAY); expect(q.length).toBeGreaterThan(300); expect(q[10]).toEqual(p[10])
})
