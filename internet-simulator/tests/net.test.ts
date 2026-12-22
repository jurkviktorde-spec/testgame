import { describe, expect, test } from 'vitest'
import { onlineDemand } from '../src/sim/demand'
import { LoadModel, localHour } from '../src/sim/load'
import { UP } from '../src/sim/net'
import { cable, H, M, play, quiet, sim, T0, world } from './helpers'

const cc = (x: string) => world.countries.findIndex(c => c.cc === x)
describe('данные', () => {
  test('объём мира', () => {
    expect(world.nodes.length).toBeGreaterThanOrEqual(300); expect(world.cables.length).toBeGreaterThanOrEqual(100); expect(world.countries.length).toBeGreaterThanOrEqual(195)
    expect(new Set(world.nodes.map(n => n.id)).size).toBe(world.nodes.length); expect(new Set(world.cables.map(n => n.id)).size).toBe(world.cables.length)
    for (const L of 'abcdefghijklm') expect(world.nodes.some(n => n.name === `${L}.root-servers.net`)).toBe(true)
  })
})
describe('маршрутизация', () => {
  test('все страны связаны, задержка правдоподобна', () => {
    const r = sim().net.last!; r.reach.forEach((v, i) => expect(v, world.countries[i].name).toBeGreaterThan(0.99))
    const l = [...r.latency]; expect(Math.min(...l)).toBeGreaterThan(5); expect(Math.max(...l)).toBeLessThan(900); expect(l[cc('DE')]).toBeLessThan(l[cc('NZ')])
  })
  test('баланс трафика: сколько запросили люди, столько вышло из узлов и прошло по каналам', () => {
    const s = sim(), r = s.net.last!; expect([...r.sent].reduce((a, b) => a + b)).toBeCloseTo(r.asked, 1); expect(r.asked / r.total).toBeGreaterThan(0.999)
    const inn = new Float64Array(s.w.sites.length); s.w.edges.forEach((e, i) => { inn[e.b] += r.down[2 * i] - r.down[2 * i + 1]; inn[e.a] += r.down[2 * i + 1] - r.down[2 * i] })
    let users = 0; for (const v of inn) if (v > 0) users += v; expect(users).toBeLessThanOrEqual(r.asked * 1.001); expect(inn.reduce((a, b) => a + b)).toBeCloseTo(0, 2)
    for (const k of ['srv', 'cdn', 'ix', 'dns', 'net'] as const) { const b = s.load.balance(k); expect(Math.abs(b.got / b.want - 1)).toBeLessThan(0.002) }
  })
  test('в обычный день ничего не перегружено', () => { for (const h of [0, 6, 12, 18]) { const s = quiet(3, T0 + h * H); expect(s.busiest(1)[0].load, s.busiest(3).map(x => x.id + x.load.toFixed(2)).join()).toBeLessThan(0.93) } })
  test('обрыв: трафик уходит на соседей', () => {
    const s = quiet(), k = s.w.cables.map((_, i) => ({ i, f: Math.max(...s.w.cableEdges[i].map(e => s.net.last!.flow[e])) })).sort((a, b) => b.f - a.f)[0], before = Float32Array.from(s.net.last!.flow)
    s.switchObjects([s.w.cables[k.i].id], false, 'x'); const r = s.net.last!, own = new Set(s.w.cableEdges[k.i]); own.forEach(e => expect(r.flow[e]).toBe(0))
    expect([...r.flow].reduce((q, v, e) => q + (own.has(e) ? 0 : Math.max(0, v - before[e])), 0)).toBeGreaterThan(k.f * 0.6)
  })
  test('перегрузка поднимает задержку и потери, усиление их снимает', () => {
    const s = quiet(); s.s.load = 2.2; play(s, 5 * M, 60); const a = s.updateNet(), hot = s.w.cables.filter(c => s.cableNow(c.id).asked > 1); expect(hot.length).toBeGreaterThan(3); expect(s.cableNow(hot[0].id).lost).toBeGreaterThan(0)
    for (const c of s.w.cables) s.setCable(c.id, { boost: 3 }); const b = s.updateNet(); expect(s.w.cables.filter(c => s.cableNow(c.id).asked > 1).length).toBeLessThan(hot.length); expect(b.latency.reduce((x, y) => x + y)).toBeLessThan(a.latency.reduce((x, y) => x + y))
  })
  test('единственный кабель острова', () => { const s = quiet(), i = s.trigger('anchor', cable(s, 'Tonga Cable').id, 0)!; expect(i.impact.by.find(x => x[0] === cc('TO'))![1] / s.demand[cc('TO')]).toBeGreaterThan(0.6); expect(i.bk).toBeLessThan(0.5) })
})
describe('живая нагрузка', () => {
  test('в каждой стране пик вечером, минимум ночью', () => {
    const day = Date.UTC(2026, 2, 11)
    for (const c of world.countries) { let max = [0, 0], min = [1e99, 0]; for (let h = 0; h < 24; h += 0.5) { const t = day + h * H, v = onlineDemand(c, t, null) * LoadModel.mix(c, t), l = localHour(c, t); if (v > max[0]) max = [v, l]; if (v < min[0]) min = [v, l] } expect(max[1], c.name).toBeGreaterThanOrEqual(17.5); expect(max[1], c.name).toBeLessThanOrEqual(23); expect(min[1], c.name).toBeGreaterThanOrEqual(1); expect(min[1], c.name).toBeLessThanOrEqual(7) }
  })
  test('мировой трафик близок к данным ITU: 9,2 ЗБ в год', () => { let v = 0; for (let h = 0; h < 24; h++) for (const c of world.countries) { const t = Date.UTC(2026, 2, 11, h); v += (onlineDemand(c, t, null) * LoadModel.mix(c, t)) / 24 } const zb = (v * 1e6 / 8) * 86400 * 365 / 1e21; expect(zb).toBeGreaterThan(7.4); expect(zb).toBeLessThan(11.5) })
  test('отключение региона: запросы уходят на соседние узлы, баланс сохраняется', () => {
    const s = quiet(), id = 'cloud:aws:eu-central-1', k = s.w.nodeIdx.get(id)!, was = s.load.asked.slice(); s.switchObjects([id], false, 'x'); play(s, 3000, 1)
    expect(s.load.asked[k]).toBe(0); let near = 0; s.w.nodes.forEach((n, i) => { if (s.load.cls[i] === 'srv' && ['DE', 'NL', 'FR', 'CH', 'BE'].includes(n.cc) && i !== k) near += s.load.asked[i] - was[i] }); expect(near).toBeGreaterThan(was[k] * 0.2)
    const b = s.load.balance('srv'); expect(Math.abs(b.got / b.want - 1)).toBeLessThan(0.002)
  })
  test('значения в границах, трафик не выше канала, показатели связаны', () => {
    const s = quiet(); for (let h = 0; h < 24; h += 3) { play(s, 3 * H, 600); for (const c of s.w.cables) { const x = s.cableNow(c.id); expect(x.load).toBeGreaterThanOrEqual(0); expect(Math.max(x.ab, x.ba)).toBeLessThanOrEqual(x.cap * 1.0001); expect(x.lost).toBeLessThan(1) } for (const n of s.w.nodes) { const v = s.view(n.id); for (const q of [v.cpu, v.mem, v.disk, v.net, v.store]) { expect(q).toBeGreaterThanOrEqual(0); expect(q).toBeLessThanOrEqual(1) } expect(v.tbps).toBeLessThanOrEqual(v.peakTbps * 1.0001); expect(v.mw).toBeGreaterThan(0); expect(v.temp).toBeLessThan(45) } } expect(UP).toBeLessThan(1)
  })
  test('температура растёт медленнее процессора', () => { const s = quiet(), id = 'cloud:gcp:us-central1'; play(s, 5 * M, 60); const a = s.view(id); s.s.load = 1.5; play(s, 3 * M, 60); const b = s.view(id), dc = (b.cpu - a.cpu) * 14, dt = b.temp - a.temp; expect(b.cpu).toBeGreaterThan(a.cpu + 0.1); expect(dt).toBeLessThan(dc * 0.5); play(s, 90 * M, 60); expect(s.view(id).temp).toBeGreaterThan(b.temp) })
  test('карточка, график и слой показывают одно значение', () => { const s = quiet(); play(s, 10 * M, 60); s.record(); for (const id of ['cloud:aws:us-east-1', 'ix:ix:de-cix-frankfurt']) { const p = s.metrics.series(id, 0, s.s.time - 5000, s.s.time); expect(Math.abs(p[p.length - 1].v - s.view(id).load)).toBeLessThan(0.01); expect(s.load.cpu[s.w.nodeIdx.get(id)!]).toBe(s.view(id).load) } const c = 'cable:marea', p = s.metrics.series(c, 0, s.s.time - 5000, s.s.time); expect(Math.abs(p[p.length - 1].v - s.cableNow(c).load)).toBeLessThan(0.02) })
  test('после восстановления короткий всплеск', () => { const s = quiet(), id = 'cloud:aws:us-east-1'; s.trigger('dns', id); const i = s.s.incidents[0]; play(s, 10 * M, 60); s.fix(i.id); play(s, 5 * M, 60); const end = s.skipEnd({ kind: 'inc', id: i.id, from: 0, rate: 1, seen: 0 }); s.detour(i.id); play(s, i.byMs + 1000, 60); expect(s.load.surge.reduce((a, b) => a + b)).toBeGreaterThan(i.impact.people * 0.1); play(s, 2 * H, 600); expect(s.load.surge.reduce((a, b) => a + b)).toBeLessThan(i.impact.people * 0.2); expect(end).toBeGreaterThan(0) })
})
