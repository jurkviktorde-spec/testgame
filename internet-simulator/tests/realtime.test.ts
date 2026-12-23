import { execSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { TOTAL } from '../src/data/phrases'
import { readClock } from '../src/sim/clock'
import { MINE_MAX, PRESET_IDS, SIZES } from '../src/sim/mine'
import { duration } from '../src/sim/format'
import { placeTime } from '../src/sim/zones'
import type { GameState } from '../src/sim/types'
import { D, H, load, M, play, quiet, sim, T0, until } from './helpers'

const json = (s: ReturnType<typeof sim>) => JSON.stringify(s.s) , shut = (s: ReturnType<typeof sim>) => { s.plan(s.s.time); return json(s) }
describe('настоящее время', () => {
  test('в интерфейсе нет способа ускорить, перемотать или остановить время', () => {
    const files = execSync('grep -rlE "" src').toString().trim().split('\n').filter(f => /\.(ts|tsx)$/.test(f)), all = files.map(f => readFileSync(f, 'utf8')).join('\n')
    expect(all).not.toMatch(/перемот|Перемот|FastForward|startSkip|sim\.skip|sim\.speed|speedOpen|10×|60×|600×|'Пауза'|игрового времени|игровых дн/); expect(readdirSync('src/ui').length).toBeGreaterThan(10)
  })
  test.each([['1 час', H, 3], ['1 день', D, 8], ['30 дней', 30 * D, 25]] as const)('%s отсутствия: мир досчитан, время совпало, итог не зависит от числа возвращений', (_, away, limit) => {
    const a = sim(9); play(a, 20 * M, 600); const s0 = shut(a), t0 = Date.now(), one = load(s0); one.resume(T0 + 20 * M + away, []); expect((Date.now() - t0) / 1000).toBeLessThan(limit); expect(one.s.time).toBe(T0 + 20 * M + away)
    const two = load(s0); two.resume(T0 + 20 * M + away / 3, []); const again = load(shut(two)); again.resume(T0 + 20 * M + away, []); if (away < 9 * D) { expect(again.s.history.map(h => [h.id, h.at, h.end])).toEqual(one.s.history.map(h => [h.id, h.at, h.end])); expect(again.s.incidents.map(i => i.id)).toEqual(one.s.incidents.map(i => i.id)) }
    for (const h of one.s.history) { expect(h.end).toBeLessThanOrEqual(one.s.time); expect(h.at).toBeLessThan(h.end) } expect(Number.isFinite(one.online)).toBe(true); const u = one.journal.stats('world').uptime; expect(u).toBeGreaterThan(0.9); expect(u).toBeLessThanOrEqual(1)
    if (away >= D) { expect(one.s.stats.total).toBeGreaterThan(3); expect(one.s.talk!.press.length).toBeGreaterThan(5); expect(one.s.talk!.press.every(p => p.t <= one.s.time)).toBe(true) }
  })
  test('часы перевели вперёд: ничего не пропустили и не заработали', () => {
    const s = sim(4); play(s, 30 * M, 600); const inc = s.trigger('anchor', 'cable:marea')!; s.fix(inc.id); play(s, 5 * M, 600); const n = s.s.stats.total, left = inc.endAt ?? 0, planned = s.plan(s.s.time).map(p => p.at - s.s.time), wall = s.s.time + 40 * D, t = load(json(s))
    void left; t.resume(wall, [], 40 * D); expect(t.s.time).toBe(wall); expect(t.s.stats.total).toBe(n); const i = t.s.incidents.find(x => x.id === inc.id)!; expect(wall - i.start).toBe(s.s.time - inc.start); expect(t.s.queue.slice(0, 5).map(p => p.at - wall)).toEqual(planned.slice(0, 5)) // ремонт не ускорился, будущее то же
    const b = load(shut(t)); b.resume(s.s.time + 3 * M, [], 0); expect(b.s.time).toBe(s.s.time + 3 * M); expect(b.s.stats.total).toBe(n) // часы вернули назад: прошло три настоящих минуты
  })
  test('часы перевели назад: события не повторяются', () => {
    const s = sim(6); s.setFreq('often'); play(s, 6 * H, 6000); const ids = s.s.history.map(h => h.id), n = s.s.stats.total, t = load(shut(s)), wall = s.s.time - 5 * H; t.resume(wall, [], -5 * H); expect(t.s.time).toBe(wall); expect(t.s.stats.total).toBe(n); expect(t.s.history.map(h => h.id)).toEqual(ids); expect(t.s.history.every(h => h.end <= wall)).toBe(true); play(t, H, 6000); expect(new Set(t.s.history.map(h => h.id)).size).toBe(t.s.history.length)
  })
  test('честные часы: перевод, перезагрузка, поправка сети, смена пояса', () => {
    let a = readClock(null, 1e12, 5000, 1); a = readClock(a, 1e12 + H, 5000 + H, 1); expect(a.skew).toBe(0); a = readClock(a, 1e12 + 31 * H, 5000 + H + 1000, 1); expect(Math.abs(a.skew - 30 * H)).toBeLessThan(2000)
    a = readClock(a, a.wall - 30 * H + M, a.mono + M, 1); expect(Math.abs(a.skew)).toBeLessThan(2000); const k = a.skew; a = readClock(a, a.wall + 2 * H, 30000, 2); expect(a.skew).toBe(k); a = readClock(a, a.wall + M + 2500, a.mono + M, 2); expect(a.skew).toBe(k) // пояс и летнее время не меняют UTC, поэтому часов не касаются
  })
  test('местное время: пояса и переход на летнее время', () => {
    const at = (s: string) => Date.parse(s); expect(placeTime(at('2026-01-15T12:00:00Z'), 'DE', 52.5, 13.4)).toBe('13:00'); expect(placeTime(at('2026-07-15T12:00:00Z'), 'DE', 52.5, 13.4)).toBe('14:00'); expect(placeTime(at('2026-07-15T12:00:00Z'), 'IN', 19, 72.8)).toBe('17:30'); expect(placeTime(at('2026-01-15T12:00:00Z'), 'US', 37.4, -122)).toBe('04:00')
  })
  test('мир старой версии, время которого убежало вперёд, открывается на времени устройства', () => {
    const s = sim(12); play(s, 5 * H, 6000); const inc = s.trigger('power', 'cloud:aws:us-east-1')!; s.fix(inc.id); const o = JSON.parse(json(s)) as GameState; for (const k of ['talk', 'traced', 'skew', 'nextAtk', 'atkFreq', 'moods'] as const) delete (o as unknown as Record<string, unknown>)[k]; (o as unknown as { speed: number }).speed = 60
    const real = s.s.time - 400 * D; o.savedAt = real; const t = load(JSON.stringify(o)); t.resume(real + 2 * M, []); expect(t.s.time).toBe(real + 2 * M); const i = t.s.incidents.find(x => x.id === inc.id)!; expect(real - i.start).toBe(s.s.time - inc.start); expect(t.s.stats.total).toBeGreaterThanOrEqual(s.s.stats.total); expect(t.s.history.every(h => h.end <= t.s.time)).toBe(true); play(t, 10 * M, 600); expect(t.s.talk).toBeTruthy()
  })
})
describe('мгновенные серверы', () => {
  test('ставятся сразу, до двух стоек, и помогают соседям и сайтам рядом', () => {
    const s = quiet(5); play(s, 5 * M, 600); expect(SIZES.map(x => x.srv)).toEqual([1, 40, 80]); const before = s.load.cpu.slice(), id = s.place({ preset: 'video', size: 2, lat: 52.52, lon: 13.4, name: 'Мой кэш' }); expect(id).toBeTruthy(); const n = s.w.node(id)!; expect(n.name).toBe('Мой кэш'); expect(s.isOn(id)).toBe(true); expect(s.s.jobs.length).toBe(0)
    play(s, 20 * M, 600); const me = s.mine()[0]; expect(me.users).toBeGreaterThan(1000); expect(me.users).toBeLessThanOrEqual(me.room); expect(me.load).toBeGreaterThan(0.01); expect(me.near.some(x => x.relief > 0)).toBe(true); expect(me.near.every(x => x.relief < 0.1)).toBe(true); expect(before.length).toBe(s.load.cpu.length - 1)
    const near = s.nearby(id); expect(near.length).toBeGreaterThan(0); expect(near.every(x => x.now < x.before)).toBe(true); s.switchObjects([id], false, 'x'); s.flow(); expect(s.nearby(id).every(x => x.now === x.before)).toBe(true)
  })
  test('океан и глушь получают спутник, объект можно изменить, перенести и удалить', () => {
    const s = quiet(5), sea = s.place({ preset: 'dns', size: 0, lat: 30, lon: -40 }), land = s.place({ preset: 'sites', size: 1, lat: 48.85, lon: 2.35 }); expect(s.w.node(sea)!.mine!.link).toBe('sat'); expect(s.w.node(land)!.mine!.link).toBe('land')
    for (const p of PRESET_IDS) { s.alter(land, { preset: p }); expect(s.w.node(land)!.mine!.preset).toBe(p); expect(s.nearby(land).length).toBeGreaterThan(0) } s.alter(land, { size: 2, name: 'Большой' }); s.alter(land, { lat: 40.4, lon: -3.7 }); expect(s.w.node(land)!.cc).toBe('ES'); expect(s.w.node(land)!.srv).toBe(80); expect(s.w.node(land)!.name).toBe('Большой')
    s.removeCustom(land); expect(s.w.node(land)).toBeUndefined(); play(s, M, 60); expect(s.mine().length).toBe(1); expect(MINE_MAX).toBeGreaterThan(50)
  })
  test('ломаются, чинятся с настоящей скоростью, их атакуют', () => { const s = quiet(5), id = s.place({ preset: 'mail', size: 1, lat: 50.1, lon: 14.4 }); play(s, M, 60); const i = s.trigger('power', id)!; expect(i.target).toBe(id); s.fix(i.id); expect(until(s, () => !s.s.incidents.length, 3 * D)).toBe(true); expect(s.s.history.at(-1)!.repairMs).toBeGreaterThan(20 * M); expect(s.victim(id)).toBe(id); expect(s.trigger('ransom', id)!.atk).toBeTruthy() })
})
describe('новости и люди', () => {
  test('не меньше 600 текстов', () => expect(TOTAL).toBeGreaterThanOrEqual(600))
  test('история в новостях идёт по порядку и совпадает с миром, после ремонта тон меняется', () => {
    const s = quiet(8); play(s, 2 * M, 600); const i = s.trigger('power', 'cloud:aws:us-east-1')!; play(s, 6 * M, 60); s.fix(i.id); s.detour(i.id); expect(s.voice!.answer(i.id, 'known')).toBe(''); expect(s.voice!.answer(i.id, 'eta')).toBe(''); until(s, () => !s.s.incidents.length, 5 * D, M); play(s, 40 * M, 600)
    const q = s.s.talk!, story = q.press.filter(a => a.story === i.id).sort((a, b) => a.t - b.t), order = ['urgent', 'detail', 'repair', 'back', 'final'], ph = story.map(a => a.phase); expect(ph[0]).toBe('urgent'); expect(ph.at(-1)).toBe('final'); expect(ph).toContain('back'); const main = ph.filter(p => p !== 'detail').map(p => order.indexOf(p)); expect([...main].sort((a, b) => a - b)).toEqual(main); expect(story.every(a => a.t >= i.at)).toBe(true)
    const h = s.s.history.at(-1)!; expect(story.at(-1)!.t).toBe(h.end); const after = q.feed.filter(p => p.topic === i.id && p.t > h.end + M), first = q.feed.filter(p => p.topic === i.id && p.t < i.at + 5 * M); expect(after.some(p => p.tone === 'glad')).toBe(true); expect(after.every(p => ['glad', 'own'].includes(p.tone))).toBe(true); expect(first.every(p => p.tone !== 'glad')).toBe(true)
  })
  test('один текст не повторяется в ближайших 100 сообщениях, пустых мест нет', () => {
    const s = sim(21); s.setFreq('chaos'); s.setAtkFreq('often'); const all: string[] = [], got = new Set<number>(); for (let k = 0; k < 400; k++) { s.tick(3 * M); for (const p of [...s.s.talk!.press.map(a => ({ id: a.id, x: a.h + ' ' + a.x })), ...s.s.talk!.feed.map(p => ({ id: p.id, x: p.x }))].sort((a, b) => a.id - b.id)) if (!got.has(p.id)) { got.add(p.id); all.push(p.x) } }
    expect(all.length).toBeGreaterThan(300); all.forEach((x, k) => { expect(x).not.toMatch(/[{}]|undefined|NaN|  /); expect(all.slice(Math.max(0, k - 100), k).includes(x), x).toBe(false) })
  }, 180000)
  test('несбывшееся обещание снижает доверие, быстрый ответ поднимает, неправда снижает сильнее', () => {
    const go = (f: (s: ReturnType<typeof sim>, id: string) => void) => { const s = quiet(8); play(s, 2 * M, 600); const i = s.trigger('power', 'cloud:aws:us-east-1')!; play(s, 3 * M, 60); const c = s.w.data.countries.findIndex(x => x.cc === 'US'), a = s.s.talk!.trust[c]; f(s, i.id); return s.s.talk!.trust[c] - a }
    const good = go((s, id) => s.voice!.answer(id, 'known')), lie = go((s, id) => s.voice!.answer(id, 'fine')), quietly = go((s, id) => s.voice!.answer(id, 'silent')); expect(good).toBeGreaterThan(0); expect(quietly).toBeLessThan(0); expect(lie).toBeLessThan(quietly)
    const late = quiet(8); play(late, 2 * M, 600); const i = late.trigger('power', 'cloud:aws:us-east-1')!; late.fix(i.id); late.voice!.answer(i.id, 'eta'); i.stages.at(-1)!.ms += 5 * H; late.s.talk!.vows[0].until = late.s.time + 5 * M; play(late, 15 * M, 600); expect(late.s.talk!.vows.length).toBe(0); expect(late.s.talk!.feed.some(p => p.tone === 'angry' && p.topic === i.id)).toBe(true)
    const kept = quiet(8); play(kept, 2 * M, 600); const j = kept.trigger('viral', 'cdn:cloudflare:london-gb')!; kept.fix(j.id); expect(kept.voice!.answer(j.id, 'eta')).toBe(''); expect(duration(kept.s.talk!.vows[0].until - kept.s.time).length).toBeGreaterThan(1)
  })
})
