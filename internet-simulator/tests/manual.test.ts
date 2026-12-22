import { describe, expect, test } from 'vitest'
import { DAY } from '../src/sim/journal'
import { cable, H, load, M, play, quiet, T0 } from './helpers'

describe('ручное включение и отключение', () => {
  test.each([['сервер', 'cloud:aws:us-east-1', '0.0.0'], ['стойка', 'cloud:aws:us-east-1', '0.3'], ['зал', 'cloud:aws:us-east-1', '1']])('%s внутри дата-центра', (_, id, key) => {
    const s = quiet(), n = s.w.node(id)!; s.switchPart(id, key, false, 'x'); const want = Math.min(n.srv, key.split('.').length === 3 ? 1 : key.includes('.') ? 40 : 4800)
    expect(Math.round(s.cutShare(id) * n.srv)).toBe(want); expect(s.serversDown).toBe(want); expect(s.isOn(id)).toBe(true); expect(Object.keys(s.s.offs)).toEqual([id])
    s.allOn(); expect(s.serversDown).toBe(want); play(s, 2.2 * H); expect(s.cutShare(id)).toBe(0); expect(s.serversDown).toBe(0); expect(s.s.offs).toEqual({})
  })
  test('включение одной стойки внутри выключенного зала', () => { const s = quiet(), id = 'cloud:aws:us-east-1'; s.switchPart(id, '0', false, 'x'); s.switchPart(id, '0.5', true, 'x'); expect(Math.round(s.cutShare(id) * s.w.node(id)!.srv)).toBe(4800); play(s, 20 * M); expect(Math.round(s.cutShare(id) * s.w.node(id)!.srv)).toBe(4760); s.switchPart(id, '0.6.1', true, 'x'); play(s, 13 * M); expect(Math.round(s.cutShare(id) * s.w.node(id)!.srv)).toBe(4759) })
  const one: [string, string][] = [['регион облака', 'cloud:aws:us-east-1'], ['точка обмена', 'ix:ix:de-cix-frankfurt'], ['корневой DNS', 'dns:l:home'], ['кабель', 'cable:marea'], ['спутники', 'sat:starlink'], ['страна', 'c:DE'], ['провайдер', 'p:aws'], ['все кабели', 'cables']]
  test.each(one)('%s: прогноз, последствия, отмена и включение обратно', (_, g) => {
    const s = quiet(), ids = s.groupIds(g), base = s.online, lat = s.net.last!.latency.slice(), f = s.forecast(ids); expect(ids.length).toBeGreaterThan(0)
    expect(f.people + f.servers).toBeGreaterThan(0); expect(s.switchObjects(ids, false, 'x')).toBeGreaterThan(0); for (const i of ids) expect(s.isOn(i)).toBe(false)
    expect(s.totalOffline).toBeGreaterThan(0); expect(Math.abs(s.totalOffline - f.people) / Math.max(s.totalOffline, 1)).toBeLessThan(0.35); expect(s.s.incidents.length).toBe(0)
    s.undo(); expect(s.online).toBeCloseTo(base, 0); for (const i of ids) expect(s.isOn(i)).toBe(true)
    s.switchObjects(ids, false, 'x'); play(s, 5 * M, 60); s.allOn(); for (const i of ids) expect(s.isOn(i)).toBe(false); let n = 0; while ((Object.keys(s.s.offs).length || s.s.incidents.length) && n++ < 40) { s.fixAll(); play(s, H) } expect(Object.keys(s.s.offs).length).toBe(0); expect(s.totalOffline).toBe(0); s.setCable('cable:marea', {}); s.updateNet(); s.net.last!.latency.forEach((v, i) => expect(Math.abs(v - lat[i])).toBeLessThan(14 + lat[i] * 0.25))
  })
  test('«Починить всё», дежурная команда и перезапуск не включают выключенное', () => {
    const s = quiet(); s.switchObjects(['cable:marea', 'cloud:gcp:europe-west4'], false, 'x'); s.trigger('power', 'cloud:aws:eu-central-1'); s.s.incidents.forEach(i => s.fix(i.id)); play(s, 26 * H)
    const t = load(JSON.stringify(s.s)); for (const x of [s, t]) { expect(x.isOn('cable:marea')).toBe(false); expect(x.isOn('cloud:gcp:europe-west4')).toBe(false); expect(Object.keys(x.s.offs).sort()).toEqual(['cable:marea', 'cloud:gcp:europe-west4']) }
  })
  test('массовое отключение перегружает соседей, это обычные сбои', () => { const s = quiet(31); s.switchObjects(s.w.cables.filter(c => c.lands.some(l => /:(us|gb|fr|es|pt)/i.test(l)) || c.km > 5000).slice(0, 60).map(c => c.id), false, 'x'); play(s, 5 * H, 60, 1000); expect(s.s.news.some(n => n.text.includes('скоро может начаться перегрузка'))).toBe(true); expect(s.s.stats.byKind.overload ?? 0).toBeGreaterThan(0) })
})
describe('uptime', () => {
  test('совпадает с расчётом по журналу событий, ручные отключения отдельно', () => {
    const s = quiet(), id = 'cloud:aws:eu-central-1', marea = cable(s, 'MAREA').id; play(s, 2 * H)
    s.trigger('power', id); play(s, H); s.fixAll(); play(s, 26 * H, 600, 500); s.switchObjects([id], false, 'x'); play(s, 3 * H); s.allOn(); play(s, 3 * H); s.switchObjects([marea], false, 'x'); play(s, 5 * H)
    const now = s.s.time, age = now - s.s.stats.since, own = (t: string, manual: boolean) => s.s.journal.filter(e => e.t === t && (manual || !e.m)).reduce((q, e) => q + ((e.b || now) - e.a) * e.w, 0)
    for (const t of [id, marea]) { const u = s.journal.stats(t); expect(u.uptime).toBeCloseTo(1 - own(t, true) / age, 9); expect(u.uptimeAuto).toBeCloseTo(1 - own(t, false) / age, 9) }
    const u = s.journal.stats(id); expect(u.n).toBe(1); expect(u.manual).toBe(1); expect(u.uptimeAuto).toBeGreaterThan(u.uptime); expect(s.journal.stats(marea).status).toBe('off')
    const bars = s.journal.bars(id, s.s.stats.since, now, 24), avg = bars.reduce((q, b) => q + b.up, 0) / 24; expect(avg).toBeCloseTo(u.uptime, 6)
  })
  test('мировой uptime из журнала равен доле обслуженных людей', () => {
    const s = quiet(); s.s.speed = 60; s.trigger('fire', 'cloud:aws:us-east-1'); play(s, 200, 250); play(s, 200, 250); s.trigger('anchor', 'cable:marea'); play(s, 26 * H)
    expect(Math.abs(s.journal.stats('world').uptime - s.s.stats.servedMin / s.s.stats.demandMin)).toBeLessThan(0.002)
  })
  test('фоновое время учитывается', () => {
    const s = quiet(); s.switchObjects(['cable:marea'], false, 'x'); s.plan(T0); const t = load(JSON.stringify(s.s)); t.resume(T0 + 10 * 3600000, []); const u = t.journal.stats('cable:marea'); expect(u.to - u.from).toBe(10 * 3600000); expect(u.uptime).toBeCloseTo(0, 6); expect(u.uptimeAuto).toBe(1)
  })
  test('сжатие старой истории не меняет итог', () => {
    const s = quiet(41); s.setFreq('often'); s.plan(T0); const t = load(JSON.stringify(s.s)); t.resume(T0 + 13 * DAY, []); t.setFreq('off'); for (const e of t.s.journal) e.b ||= t.s.time; t.s.incidents = []; const ids = ['world', 'c:DE', 'p:aws', 's:video', t.s.journal[0].t], a = ids.map(i => t.journal.stats(i)); expect(t.s.journal.length).toBeGreaterThan(100)
    t.s.time += 95 * DAY; const before = ids.map(i => t.journal.stats(i)); t.journal.compact(); const after = ids.map(i => t.journal.stats(i)); expect(t.s.journal.length).toBeLessThan(20); after.forEach((u, i) => { expect(u.uptime).toBeCloseTo(before[i].uptime, 5); expect(u.n).toBe(before[i].n) }); expect(a.length).toBe(5)
  })
  test('включение занимает реальное время, выключение мгновенное, перемотка доводит до конца', () => {
    const s = quiet(), id = 'cloud:aws:us-east-1'; s.switchObjects([id], false, 'x'); expect(s.load.asked[s.w.nodeIdx.get(id)!] >= 0).toBe(true); const lost = s.totalOffline; s.switchObjects([id], true, 'x'); const u = s.s.offs[id].up!; expect(u.b - u.a).toBeGreaterThan(20 * M); expect(u.b - u.a).toBeLessThan(2.2 * H)
    play(s, (u.b - u.a) / 2, 60); expect(s.totalOffline).toBeLessThan(lost * 0.7); expect(s.totalOffline).toBeGreaterThan(lost * 0.3); s.startSkip('boot', id); let n = 0; while (s.skip && n++ < 200) s.tick(100); expect(s.isOn(id)).toBe(true); expect(s.totalOffline).toBe(0); expect(s.s.journal[0].b).toBe(u.b)
  })
})
