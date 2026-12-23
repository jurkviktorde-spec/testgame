import { beforeAll, expect, it } from 'vitest'
import { APPS } from '../src/data/apps'
import { COMPLAIN } from '../src/sim/apps'
import { DEFAULTS } from '../src/sim/settings'
import { api, snap, tick } from '../src/worker/host'
import type { NotePlan } from '../src/sim/notify'
import { T0, world } from './helpers'

/** The list, the site screen, the map, the live check, the charts and the notifications must tell the same story. */
const CC = ['DE', 'US', 'JP', 'BR', 'RU', 'NG', 'IS'], ci = (cc: string) => world.countries.findIndex(c => c.cc === cc)
const play = (min: number) => { api.speed(600); for (let i = 0; i < min; i++) tick(100) }
beforeAll(async () => { await api.start({ slot: 't', state: null, now: T0, actions: [], name: 'Тест' }); api.world({ freq: 'off' }) })

function check() {
  const list = api.sites(), dots = snap().apps
  list.forEach((x, i) => {
    const s = api.site(x.id, CC[i % CC.length]); expect([s.st, dots[i]], x.name).toEqual([x.st, x.st]); expect(s.ms).toBe(x.ms); expect(s.err).toBe(x.err); expect(s.slowC + s.partC + s.downC).toBe(x.bad)
    for (const [k, n] of [[1, s.slowC], [2, s.partC], [3, s.downC]]) expect([...s.map].filter(v => v === k).length).toBe(n)
    if (s.st) { expect(s.causes.length, x.name).toBeGreaterThan(0); expect(s.text).toContain(s.causes[0].text) }
    expect(api.siteSeries(x.id, 'ms', 3600000).p.at(-1)!.v).toBeCloseTo(s.ms, -1); expect(api.siteSeries(x.id, 'err', 3600000).p.at(-1)!.v).toBeCloseTo(s.err, 2)
    const c = api.siteSeries(x.id, 'complain', 3600000).p.at(-1)!.v, h = api.siteSeries(x.id, 'hurt', 3600000).p.at(-1)!.v; expect(Math.abs(c - s.complaints)).toBeLessThan(s.complaints * 0.1 + 2); expect(Math.abs(h - s.hurt)).toBeLessThan(s.hurt * 0.05 + 100)
    for (const cc of CC) {
      const p = api.probe(x.id, cc), k = ci(cc); expect(p.st, `${x.name} ${cc}`).toBe(s.map[k]); if (p.st === 9) continue; expect(p.ms).toBe(s.msBy[k]); expect(p.err).toBe(s.errBy[k])
      const f = api.siteFns(x.id, cc); expect(f).toEqual(p.fns); const chain = api.siteChain(x.id, cc); if (p.st) { expect(chain.some(l => l.role !== 'user' && l.st > 0), `${x.name} ${cc}: звено`).toBe(true); expect(p.text).toContain(api.site(x.id, cc).here!.causes[0].text) } else expect(chain.filter(l => l.st > 1).length, `${x.name} ${cc}`).toBe(0)
    }
  })
  return list
}
/** Lets the last minute of the charts fill with the present state. */
const settle = () => { api.speed(1); for (let i = 0; i < 80; i++) tick(1000) }

it('обычный день: всё работает, графики и карта согласны', () => { settle(); const l = check(); expect(l.every(x => x.st === 0)).toBe(true) })
it('выключен весь AWS: одна и та же картина везде, после включения всё возвращается', () => {
  const ids = api.group('p:aws'), f = api.forecast(ids).sites; api.switch(ids, false, 'AWS'); settle(); const l = check()
  for (const x of l.filter(x => x.st)) { expect(f.map(s => 'a:' + s.id)).toContain(x.id); expect(api.site(x.id).causes.some(c => c.id === 'p:aws'), x.name).toBe(true) }
  expect(l.filter(x => x.st === 3).length).toBeGreaterThan(8); api.allOn(); play(400); settle(); expect(check().every(x => x.st === 0 && x.bad === 0)).toBe(true)
})
it('авария: список на экране сбоя и строка уведомления одинаковы', () => {
  api.trigger('fire', 'cloud:aws:us-east-1'); settle(); check(); const inc = snap(true).slow!.incidents.at(-1)!, h = api.siteHits(inc.id)!, t = (JSON.parse(api.save({ now: T0, set: DEFAULTS.notify, pause: false }).plan) as NotePlan).tracks.find(x => x.id === inc.id)!
  expect(t.sites).toBe(h.line); expect(h.line).toMatch(/^(Не работа|Работа)/); for (const x of h.list.filter(x => x.world)) expect(x.now, x.name).toBe(x.world)
  api.fix(inc.id); api.skip('inc', inc.id); for (let i = 0; i < 4000 && snap().skip; i++) tick(100); settle(); expect(check().every(x => x.st === 0)).toBe(true); expect(api.site('a:reddit').fails).toBeGreaterThan(0)
})
it('сломанная функция видна в функциях и в живой проверке, остальное работает', () => {
  api.breakSite('youtube:upload'); settle(); const f = api.probe('a:youtube', 'DE').fns; expect(f.find(x => x.id === 'upload')!.st).toBe(3); expect(f.find(x => x.id === 'watch')!.st).toBe(0); check()
  api.mendSite('youtube:upload'); play(120); expect(api.probe('a:youtube', 'DE').fns.every(x => x.st === 0)).toBe(true)
})
it('избранное с колокольчиком: уведомления о сбое и восстановлении в плане', () => {
  api.bell('a:reddit'); expect(snap(true).slow!.fav).toContain('a:reddit'); api.trigger('fire', 'cloud:aws:us-east-1'); const p = JSON.parse(api.save({ now: T0, set: DEFAULTS.notify, pause: false }).plan) as NotePlan
  expect(p.tracks.find(t => t.title.includes('us-east-1'))!.fav[0]).toMatchObject({ a: 'reddit', n: 'Reddit' }); expect(p.hold).toEqual([]); api.breakSite('reddit'); expect((JSON.parse(api.save({ now: T0, set: DEFAULTS.notify, pause: false }).plan) as NotePlan).hold).toEqual(['reddit'])
  api.fav('a:reddit'); expect(snap(true).slow!.bells).toEqual([]); expect(APPS.length).toBeGreaterThanOrEqual(60); expect(COMPLAIN(1e8, 0.9, 1)).toBeGreaterThan(COMPLAIN(1e8, 0, 0) * 20)
})
