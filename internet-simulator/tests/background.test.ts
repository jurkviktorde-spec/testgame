import { describe, expect, test } from 'vitest'
import { buildNotes, inQuiet, noteCounts } from '../src/sim/notify'
import { DEFAULTS } from '../src/sim/settings'
import { load, play, sim, T0 } from './helpers'

const H = 3600000, set = { ...DEFAULTS.notify, quiet: false, maxPerDay: 50 }
describe('фоновый план', () => {
  test('состояние после возвращения совпадает с планом и уведомлениями', () => {
    const s = sim(11); s.s.freq = 'often'; s.s.speed = 60; play(s, 40); const now = T0 + 5e7, planned = s.plan(now), notes = buildNotes(s, planned, set, now, 0), json = JSON.stringify(s.s), offset = now - s.s.time
    expect(planned.length).toBeGreaterThan(50)
    const t = load(json), back = now + 30 * H; t.resume(back, [])
    expect(t.s.time).toBe(back - offset) // в фоне время шло с обычной скоростью
    const due = planned.filter(p => p.at <= t.s.time); expect(due.length).toBeGreaterThan(5)
    for (const p of due) {
      const h = t.s.history.find(x => x.id === p.id), i = t.s.incidents.find(x => x.id === p.id); expect(h || i, p.id).toBeTruthy()
      expect(h ? h.people : i!.impact.people).toBe(p.impact.people); expect(h ? h.at : i!.at).toBe(p.at)
      const n = notes.notes.flatMap(x => x.items).find(x => x.id === p.id); if (n) { expect(n.people).toBe(p.impact.people); expect(n.title).toBe(h ? h.title : i!.title); expect(n.at - offset).toBe(p.at); if (h) expect(Math.abs(h.end - h.at - n.autoMs)).toBeLessThan(2) }
    }
  })
  test('«Починить» из уведомления: длительность и итог совпадают с нативным расчётом', () => {
    const s = sim(12); s.s.freq = 'often'; const now = T0, planned = s.plan(now), notes = buildNotes(s, planned, set, now, 0), first = notes.notes[0].items[0], press = first.at + 7 * 60000, t = load(JSON.stringify(s.s))
    const r = t.resume(press + 20 * 60000, [{ id: first.id, at: press }]), h = t.s.history.find(x => x.id === first.id)!
    const p = (press - first.at) / first.autoMs, native = press + (1 - p) * first.fixMs - first.at
    expect(h.byPlayer).toBe(true); expect(h.bg).toBe(true); expect(Math.abs(h.end - h.at - native)).toBeLessThan(2); expect(h.people).toBe(first.people); expect(h.stars).toBe(3); expect(r.items.some(x => x.id === first.id)).toBe(true)
  })
  test('возвращение по частям даёт то же, что и одним куском', () => {
    const s = sim(13); s.s.freq = 'often'; s.plan(T0); const j = JSON.stringify(s.s), a = load(j), b = load(j); a.resume(T0 + 20 * H, [])
    b.resume(T0 + 20 * H, []); expect(JSON.stringify(b.s)).toBe(JSON.stringify(a.s))
  })
  test('ручные отключения не попадают в уведомления и переживают фон', () => {
    const s = sim(14); s.s.freq = 'often'; s.switchObjects(['cloud:aws:us-east-1', 'cable:marea'], false, 'x'); const planned = s.plan(T0); expect(planned.some(p => p.kind === 'off' || p.target === 'cloud:aws:us-east-1' || p.target === 'cable:marea')).toBe(false)
    const t = load(JSON.stringify(s.s)); t.resume(T0 + 48 * H, []); expect(t.isOn('cloud:aws:us-east-1')).toBe(false); expect(t.isOn('cable:marea')).toBe(false); expect(Object.keys(t.s.offs).length).toBe(2)
  })
  test('тихие часы, дневной лимит, только крупные, объединение, выключено', () => {
    const s = sim(15); s.s.freq = 'chaos'; const p = s.plan(T0)
    const q = buildNotes(s, p, DEFAULTS.notify, T0, 0); expect(q.notes.length).toBeGreaterThan(10)
    const days = new Map<string, number>(); for (const n of q.notes) { expect(inQuiet(n.at, 22 * 60, 8 * 60)).toBe(false); const k = new Date(n.at).toDateString(); days.set(k, (days.get(k) ?? 0) + 1) } expect(Math.max(...days.values())).toBeLessThanOrEqual(5)
    expect(buildNotes(s, p, { ...set, onlyBig: true }, T0, 0).notes.every(n => n.items.every(i => i.people >= 1e6))).toBe(true)
    expect(buildNotes(s, p, set, T0, 0).notes.some(n => n.items.length > 1)).toBe(true); expect(buildNotes(s, p, { ...set, on: false }, T0, 0).notes.length).toBe(0)
    expect(buildNotes(s, p, DEFAULTS.notify, T0, 5).notes.filter(n => new Date(n.at).toDateString() === new Date(T0).toDateString()).length).toBe(0)
  })
  test('формат чисел как в задании', () => expect(noteCounts({ servers: 1240, devices: 8.4e6, people: 3.1e6 }).replace(/\u00a0/g, ' ')).toBe('Серверов: 1 240 · Устройств: 8,4 млн · Людей: 3,1 млн'))
})
