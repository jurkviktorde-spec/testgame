import { describe, expect, test } from 'vitest'
import { buildNotes, course, inQuiet, noteCounts } from '../src/sim/notify'
import { DEFAULTS } from '../src/sim/settings'
import { D, H, load, M, play, sim, T0 } from './helpers'

const set = { ...DEFAULTS.notify, quiet: false, maxPerDay: 50 }
const away = (seed: number, freq: 'often' | 'real' = 'often') => { const s = sim(seed); s.setFreq(freq); return s }
describe('фоновый план', () => {
  test('состояние после возвращения совпадает с планом и уведомлениями, старый мир переходит на время устройства', () => {
    const old = away(11); play(old, 40 * M, 60); const now = T0 + 5e7, s = load(JSON.stringify(old.s)); s.resume(now, []); expect(s.s.time).toBe(now); const planned = s.plan(now), plan = buildNotes(s, planned, set, now), json = JSON.stringify(s.s), offset = 0
    expect(planned.length).toBeGreaterThan(100); const t = load(json), back = now + 30 * H; t.resume(back, []); expect(t.s.time).toBe(back) // мир версии 1.1 со своим временем встал на часы устройства, все расстояния во времени сохранились
    const due = planned.filter(p => p.at + offset <= t.s.time); expect(due.length).toBeGreaterThan(5)
    for (const p of due) {
      const h = t.s.history.find(x => x.id === p.id), i = t.s.incidents.find(x => x.id === p.id); expect(h || i, p.id).toBeTruthy(); expect(h ? h.people : i!.impact.people).toBe(p.impact.people); expect(h ? h.at : i!.at).toBe(p.at + offset)
      const n = plan.tracks.find(x => x.id === p.id); if (n) { const c = course(n); expect(n.people).toBe(p.impact.people); expect(n.title).toBe(h ? h.title : i!.title); expect(n.text).toBe(h ? h.cause : i!.text); expect(n.at - offset).toBe(p.at); if (h) expect(h.end, h.kind).toBe(c.end); else expect(c.end).toBeGreaterThan(back) }
    }
  })
  test('кнопки в уведомлении: время обхода и ремонта совпадает с расчётом телефона', () => {
    const s = away(12), now = T0, planned = s.plan(now), plan = buildNotes(s, planned, set, now), json = JSON.stringify(s.s)
    for (const t0 of plan.notes.slice(0, 4).map(n => plan.tracks[n.tracks[0]])) {
      const press = t0.at + 4 * M, c = course(t0, press, press + 30000), t = load(json); t.resume(Math.min(c.end + M, now + 13 * D), [{ id: t0.id, at: press, act: 'fix' }, { id: t0.id, at: press + 30000, act: 'by' }]); const h = t.s.history.find(x => x.id === t0.id)
      if (h) { expect(h.end).toBe(c.end); expect(h.byPlayer).toBe(true); expect(h.bg).toBe(true); expect(h.people).toBe(t0.people); expect(Math.abs(h.at + h.backMs - c.back)).toBeLessThan(2); expect(h.stars).toBe(3) } else { const i = t.s.incidents.find(x => x.id === t0.id)!; expect(i.start).toBe(press); expect(i.by).toBe(press + 30000) }
    }
  })
  test('начатый в игре длинный ремонт продолжается в фоне и заканчивается вовремя', () => { const s = away(13), i = s.trigger('anchor', 'cable:marea')!; s.fix(i.id); s.detour(i.id); play(s, 10 * M, 60); const now = T0 + 7 * H, planned = s.plan(now), tr = buildNotes(s, planned, set, now).tracks.find(x => x.id === i.id)!, c = course(tr); expect(tr.mine).toBe(true); const t = load(JSON.stringify(s.s)); t.resume(c.end + 1000, []); expect(t.s.history.find(h => h.id === i.id)!.end).toBe(c.end) })
  test('повторный запуск плана не меняет будущее', () => { const s = away(14, 'real'), a = s.plan(T0).map(p => p.id + p.at); play(s, 30 * M, 60); const b = s.plan(T0 + 30 * M).map(p => p.id + p.at); expect(a.slice(-b.length)).toEqual(b); expect(b.length).toBeGreaterThan(a.length - 3) })
  test('ручные отключения не попадают в уведомления и переживают фон', () => {
    const s = away(15); s.switchObjects(['cloud:aws:us-east-1', 'cable:marea'], false, 'x'); const planned = s.plan(T0); expect(planned.some(p => p.kind === 'off' || p.target === 'cloud:aws:us-east-1' || p.target === 'cable:marea')).toBe(false)
    const t = load(JSON.stringify(s.s)); t.resume(T0 + 48 * H, []); expect(t.isOn('cloud:aws:us-east-1')).toBe(false); expect(t.isOn('cable:marea')).toBe(false); expect(Object.keys(t.s.offs).length).toBe(2)
  })
  test('нагрузка за время отсутствия появляется на графиках', () => { const s = away(16, 'real'); s.plan(T0); const t = load(JSON.stringify(s.s)); t.resume(T0 + 26 * H, []); expect(t.metrics.series('world', 2, t.s.time - 24 * H, t.s.time).length).toBeGreaterThan(60); expect(t.metrics.series('cable:marea', 0, t.s.time - 10 * M, t.s.time).length).toBeGreaterThan(30) })
  test('тихие часы, только крупные, объединение, выключено', () => {
    const s = away(17), p = s.plan(T0), q = buildNotes(s, p, DEFAULTS.notify, T0); expect(q.notes.length).toBeGreaterThan(10); for (const n of q.notes) expect(inQuiet(n.at, 22 * 60, 8 * 60)).toBe(false)
    const big = buildNotes(s, p, { ...set, onlyBig: true }, T0); expect(big.notes.every(n => n.tracks.every(i => big.tracks[i].people >= 1e6))).toBe(true)
    expect(buildNotes(s, p, set, T0).notes.some(n => n.tracks.length > 1)).toBe(true); expect(buildNotes(s, p, { ...set, on: false }, T0).notes.length).toBe(0)
  })
  test('формат чисел как в задании', () => expect(noteCounts({ servers: 1240, devices: 8.4e6, people: 3.1e6 }).replace(/\u00a0/g, ' ')).toBe('Серверов: 1 240 · Устройств: 8,4 млн · Людей: 3,1 млн'))
})
