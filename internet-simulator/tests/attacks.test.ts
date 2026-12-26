import { describe, expect, test } from 'vitest'
import { actMs, ATK, ATTACKS, courseOf, GROUPS, GUARD, valueAt } from '../src/sim/attacks'
import { course, trackOf } from '../src/sim/notify'
import type { AttackKind, Defence, Guard, Incident } from '../src/sim/types'
import { H, M, play, sim, T0, until } from './helpers'

const TARGET: Record<AttackKind, string> = { ddos: 'ix:ix:de-cix-frankfurt', ransom: 'cloud:aws:eu-central-1', hack: 'cloud:aws:us-west-2', theft: 'cloud:azure:westeurope', hijack: 'cloud:aws:sa-east-1', spoof: 'dns:l:home', phish: 'cloud:aws:eu-west-1', botnet: 'cloud:aws:ca-central-1', supply: 'cloud:aws:ap-south-1', wiper: 'cloud:aws:ap-northeast-1', brute: 'cloud:aws:us-east-2', insider: 'cloud:azure:northeurope' }
const calm = (seed = 3) => { const s = sim(seed); s.setFreq('off'); s.setAtkFreq('off'); return s }
const start = (k: AttackKind, seed = 3, guards: Guard[] = []) => { const s = calm(seed), id = s.victim(TARGET[k])!; for (const g of guards) (s.s.nodes[id] ??= s.ns(id)).def = { ...s.ns(id).def, [g]: true } as never; const i = s.trigger(k, id)!; return { s, i } }
const adv = (s: ReturnType<typeof sim>, to: number) => { while (s.s.time < to) s.tick(Math.min(30 * M, to - s.s.time)) }
const as = (i: Incident, acts: Partial<Record<Defence, number>>) => ({ kind: i.kind, r: i.r, at: i.at, atk: { ...i.atk!, acts } })

describe('атаки', () => {
  test.each(ATTACKS)('%s: проходит все этапы, если не отвечать, и потом заканчивается', k => {
    const { s, i } = start(k), seen: number[] = [i.stage]; i.duty = 1e12 // дежурных нет
    const c = courseOf(i); expect(c.stage.map(x => x[1])).toEqual([0, 1, 2, 3, 4]); expect(c.peak).toBeGreaterThan(0.95)
    for (const [t, n] of c.stage.slice(1)) { adv(s, t + 2000); const x = s.s.incidents.find(q => q.id === i.id); if (x) { expect(x.stage).toBe(n); seen.push(n) } }
    adv(s, c.end + 1000); const h = s.s.history.find(x => x.id === i.id)!; expect(h).toBeTruthy(); expect(h.end).toBe(c.end); expect(seen.slice(0, 4)).toEqual([0, 1, 2, 3])
    expect(h.log.length).toBeGreaterThanOrEqual(5); expect(GROUPS[h.atk!.group]).toBeTruthy(); expect(h.mal!.some(v => v > 0.02)).toBe(true)
  }, 180000)
  test.each(ATTACKS)('%s: чем раньше ответ, тем меньше ущерб; каждая кнопка делает обещанное', k => {
    const { i } = start(k), base = courseOf(as(i, {})), acts = Object.keys(ATK[k].acts) as Defence[], harm = (c: ReturnType<typeof courseOf>) => { let v = 0; for (let t = i.at; t < i.at + 40 * 24 * H; t += 20 * M) v += valueAt(c, c.harm, t); return v }
    const st = (n: number) => base.stage[n][0], main: Defence = ATK[k].acts.repel ? 'repel' : 'isolate', at = [i.at + M, st(1) + M, st(2) + M, st(3) + M].map(t => harm(courseOf(as(i, { [main]: t })))); for (let n = 1; n < 4; n++) expect(at[n]).toBeGreaterThanOrEqual(at[n - 1]); expect(at[0]).toBeLessThan(at[3]); expect(at[3]).toBeLessThan(harm(base) + 1)
    for (const a of acts) {
      const e = ATK[k].acts[a]!, t = st(1) + M, c = courseOf(as(i, { [a]: t })), done = t + actMs(i as Incident, a); expect(e.hint.length).toBeGreaterThan(20)
      if (e.e === 'stop') expect(c.over).toBeLessThanOrEqual(done)
      if (e.e === 'cut') { expect(c.hits.every(x => x === Infinity || x <= t)).toBe(true); expect(valueAt(c, c.hw, t + M)).toBe(1); expect(c.over).toBeLessThanOrEqual(done) } // дальше не идёт, объект отключён
      if (e.e === 'damp') expect(valueAt(c, c.mal, st(3) + M)).toBeLessThan(valueAt(base, base.mal, st(3) + M) * (e.k! + 0.05))
      if (e.e === 'slow') expect(c.stage.find(x => x[1] === 3)![0]).toBeGreaterThan(st(3))
      if (e.e === 'heal') { const late = courseOf(as(i, { [main]: st(3) + M, [a]: st(3) + 2 * M })), without = courseOf(as(i, { [main]: st(3) + M })); expect(late.end).toBeLessThanOrEqual(without.end) }
      if (e.e === 'find') { expect(c.found).toBe(done); if (e.ends) expect(c.over).toBeLessThanOrEqual(done) }
    }
  })
  test('план для Android совпадает с симуляцией, когда бы ни нажали «Отразить»', () => {
    for (const k of ATTACKS) for (const seed of [3, 8]) { const { s, i } = start(k, seed), t = trackOf(s, i, 0), c0 = courseOf(i), act: Defence = ATK[k].acts.repel ? 'repel' : 'isolate'; for (const p of [i.at + M, ...c0.stage.slice(1, 4).map(x => x[0] + 90000), i.at + i.duty - 1000]) if (p < i.at + i.duty) { const c = courseOf(as(i, { [act]: p })), x = course(t, p); expect(Math.abs(x.end - c.end), `${k} ${seed}`).toBeLessThan(3); expect(Math.abs(x.back - c.over)).toBeLessThan(3) } }
  })
  test('кнопка в игре: «Отразить» останавливает атаку, отчёт показывает, что сделал игрок', () => {
    const { s, i } = start('ddos'); play(s, 6 * M, 10); expect(s.defend(i.id, 'repel')).toBe(''); expect(s.defend(i.id, 'repel')).toBe('Уже сделано'); until(s, () => !s.s.incidents.some(x => x.id === i.id), 3 * H); const h = s.s.history.find(x => x.id === i.id)!; expect(h.byPlayer).toBe(true); expect(h.stars).toBeGreaterThanOrEqual(2); expect(h.end - h.at).toBeLessThan(H)
  })
  test('защита заранее снижает ущерб и риск, но не до нуля', () => {
    for (const [k, g] of [['ddos', 'filter'], ['ransom', 'copy'], ['hack', 'patch'], ['theft', 'twofa']] as [AttackKind, Guard][]) {
      const a = start(k), b = start(k, 3, [g]), ca = courseOf(a.i), cb = courseOf(b.i); expect(b.i.r).toBe(a.i.r)
      if (g === 'copy') { const late = (x: Incident) => { const c = courseOf(as(x, {})), t = c.stage[3][0] + M, y = courseOf(as(x, { repel: t, restore: t + M })); return y.end - y.over }; expect(late(b.i)).toBeLessThan(late(a.i) * 0.3); expect(late(b.i)).toBeGreaterThan(H) } else { expect(b.i.impact.people + 0).toBeLessThanOrEqual(a.i.impact.people); expect(cb.stage[3][0]).toBeGreaterThan(ca.stage[3][0]) }
      expect(b.i.impact.people).toBeGreaterThan(0)
    }
    const s = calm(); s.protect([TARGET.ddos], 'filter'); expect(s.s.jobs.some(j => j.kind === 'guard')).toBe(true); play(s, GUARD.filter.hours[1] * H + H, 600); expect(s.ns(TARGET.ddos).def?.filter).toBeTruthy()
  })
  test('частота атак: выключены значит ни одной, часто значит часто', () => {
    const n = (f: 'off' | 'often') => { const s = calm(); s.setAtkFreq(f); return s.plan(T0).filter(p => ATTACKS.includes(p.kind as AttackKind)).length }; expect(n('off')).toBe(0); expect(n('often')).toBeGreaterThan(20)
  })
  test('вирус заражает соседей, изоляция спасает тех, до кого он не дошёл', () => {
    const { s, i } = start('ransom'); i.duty = 1e12; const c = courseOf(i); expect(i.atk!.inf.length).toBeGreaterThan(0); adv(s, Math.max(...c.hits) + 1000); expect(i.log.some(l => l.text.includes('заразил') || i.atk!.inf.some(x => l.text.includes(s.name(x.id))))).toBe(true)
    const x = courseOf(as(i, { isolate: c.stage[1][0] })); expect(x.hits.every(t => t === Infinity)).toBe(true)
  })
})
