import { describe, expect, test } from 'vitest'
import { onlineDemand } from '../src/sim/demand'
import { cable, load, play, sim, T0, world } from './helpers'

describe('данные', () => {
  test('объём мира', () => {
    expect(world.nodes.length).toBeGreaterThanOrEqual(300); expect(world.cables.length).toBeGreaterThanOrEqual(100); expect(world.countries.length).toBeGreaterThanOrEqual(195)
    expect(new Set(world.nodes.map(n => n.id)).size).toBe(world.nodes.length); expect(new Set(world.cables.map(n => n.id)).size).toBe(world.cables.length)
    for (const L of 'abcdefghijklm') expect(world.nodes.some(n => n.name === `${L}.root-servers.net`)).toBe(true)
  })
})
describe('маршрутизация', () => {
  test('все страны связаны, задержка правдоподобна', () => {
    const r = sim().net.last!
    r.reach.forEach((v, i) => expect(v, world.countries[i].name).toBeGreaterThan(0.99))
    const l = [...r.latency]; expect(Math.min(...l)).toBeGreaterThan(5); expect(Math.max(...l)).toBeLessThan(900)
    const de = l[world.countries.findIndex(c => c.cc === 'DE')], nz = l[world.countries.findIndex(c => c.cc === 'NZ')]; expect(de).toBeLessThan(nz)
  })
  test('в обычный день кабели не перегружены', () => { const s = sim(); expect(s.w.edges.filter((e, i) => e.kind === 'sea' && s.net.last!.load[i] > 1.12).length).toBeLessThanOrEqual(2) })
  test('обрыв: трафик уходит на соседей, часть из них нагружается сильнее', () => {
    const s = sim(), c = s.w.cables.map((_, i) => ({ i, f: Math.max(...s.w.cableEdges[i].map(e => s.net.last!.flow[e])) })).sort((a, b) => b.f - a.f)[0], before = Float32Array.from(s.net.last!.flow)
    s.setCable(s.w.cables[c.i].id, { on: false }); const r = s.updateNet(), own = new Set(s.w.cableEdges[c.i])
    own.forEach(e => expect(r.flow[e]).toBe(0))
    const gain = [...r.flow].reduce((q, v, e) => q + (own.has(e) ? 0 : Math.max(0, v - before[e])), 0); expect(gain).toBeGreaterThan(c.f * 0.6)
  })
  test('перегрузка поднимает задержку, усиление её снимает', () => {
    const s = sim(); s.s.load = 2; const a = s.updateNet(), over = [...a.load].filter(v => v > 1).length; expect(over).toBeGreaterThan(5)
    for (const c of s.w.cables) s.setCable(c.id, { boost: 3 }); const b = s.updateNet(); expect([...b.load].filter((v, i) => s.w.edges[i].kind === 'sea' && v > 1).length).toBeLessThan([...a.load].filter((v, i) => s.w.edges[i].kind === 'sea' && v > 1).length)
    expect(b.latency.reduce((x, y) => x + y)).toBeLessThan(a.latency.reduce((x, y) => x + y))
  })
  test('единственный кабель острова: обрыв оставляет без связи почти всех', () => {
    const s = sim(), i = s.trigger('anchor', cable(s, 'Tonga Cable').id, 0)!, to = world.countries.findIndex(c => c.cc === 'TO')
    expect(i.impact.by.find(x => x[0] === to)![1] / s.demand[to]).toBeGreaterThan(0.6)
  })
})
describe('суточный цикл', () => {
  test('ночью в стране меньше людей, чем вечером', () => { for (const cc of ['DE', 'JP', 'BR', 'US']) { const c = world.countries.find(x => x.cc === cc)!, off = c.tz[0][0], at = (h: number) => onlineDemand(c, Date.UTC(2026, 5, 10, h) - off * 3600000, null); expect(at(4)).toBeLessThan(at(20) * 0.45) } })
  test('мир: от 1,5 до 4 млрд онлайн', () => { for (let h = 0; h < 24; h++) { const v = world.countries.reduce((q, c) => q + onlineDemand(c, T0 + h * 3600000), 0); expect(v).toBeGreaterThan(1.5e9); expect(v).toBeLessThan(4e9) } })
})
describe('сбои', () => {
  test('ремонт в одно нажатие, восстановление и одинаковые числа везде', () => {
    const s = sim(); s.s.freq = 'off'; const base = s.online, i = s.trigger('anchor', cable(s, 'MAREA').id)!
    expect(i.impact.people).toBeGreaterThan(50000); expect(Math.abs(s.totalOffline - i.impact.people)).toBeLessThan(1); expect(s.serversDown).toBe(i.impact.servers)
    expect(i.impact.by.reduce((q, x) => q + x[1], 0)).toBe(i.impact.people)
    s.fix(i.id); play(s, 30); expect(s.s.incidents.length).toBe(0); expect(s.totalOffline).toBe(0)
    const h = s.s.history[0]; expect(h.people).toBe(i.impact.people); expect(h.stars).toBe(3); expect(h.end).toBeGreaterThan(h.at); expect(Math.abs(s.online - base) / base).toBeLessThan(0.01)
  })
  test('дежурная команда чинит сама, но медленнее', () => { const s = sim(); s.s.freq = 'off'; s.trigger('power', 'cloud:aws:eu-central-1'); play(s, 60); expect(s.s.incidents.length).toBe(1); play(s, 220); expect(s.s.incidents.length).toBe(0); expect(s.s.history[0].byPlayer).toBe(false); expect(s.s.history[0].stars).toBe(1) })
  test('каждый вид сбоя создаётся и чинится каждым способом', () => {
    for (const k of ['anchor', 'quake', 'power', 'heat', 'fire', 'flood', 'bgp', 'dns', 'cert', 'update', 'ddos', 'disk', 'viral'] as const) {
      const s = sim(3); s.s.freq = 'off'; const n = s.methods(s.trigger(k)!).length
      for (let m = 0; m < n; m++) { const i = s.s.incidents[0] ?? s.trigger(k)!; expect(i.text.length).toBeGreaterThan(20); expect(i.impact.servers).toBeGreaterThan(0); s.fix(i.id, s.methods(i)[m].id); s.boostFix(i.id); play(s, 50, 250); expect(s.s.incidents.length, k).toBe(0) }
    }
  })
  test('каскад: сбой DNS и CDN задевает сервисы', () => { const s = sim(); s.trigger('dns', 'dns:l:home'); s.trigger('dns', 'dns:a:home'); expect(s.services().find(v => v.id === 'banks')!.health).toBeLessThan(0.97) })
  test('сохранение и загрузка дают то же состояние', () => {
    const s = sim(); s.trigger('fire', 'cloud:ovh:sbg'); play(s, 5); s.fix(s.s.incidents[0].id); s.buildDc('Мой ЦОД', 'Осло', 'NO', 59.9, 10.7, 50000); const json = JSON.stringify(s.s), t = load(json)
    expect(JSON.stringify(t.s)).toBe(json); expect(t.online).toBeCloseTo(s.online, 0); s.s.freq = t.s.freq = 'off'; play(s, 40); play(t, 40); expect(t.s.time).toBe(s.s.time); expect(t.s.incidents.length).toBe(0); expect(t.s.history.map(h => [h.id, h.at, h.end, h.people])).toEqual(s.s.history.map(h => [h.id, h.at, h.end, h.people])); expect(t.online).toBeCloseTo(s.online, 0)
  })
  test('аварии не выбирают выключенные объекты и частота «выкл» их останавливает', () => { const s = sim(); s.s.freq = 'off'; play(s, 400, 500); expect(s.s.stats.total).toBe(0) })
})
