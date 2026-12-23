import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { big, duration } from '../src/sim/format'
import { buildNotes, course, noteCounts, roughly } from '../src/sim/notify'
import { DEFAULTS } from '../src/sim/settings'
import type { NativeAction } from '../src/sim/types'
import { sim } from './helpers'

/** Writes the file from which the Kotlin tests check that Android calculates exactly the same as the simulation. */
it('фикстура для Kotlin: те же моменты, числа и подписи', () => {
  const now = Date.UTC(2026, 11, 20, 9), s = sim(7, now), a = (s.s.bells = ['outlook', 'youtube', 'fortnite'], s.trigger('anchor', 'cable:marea'))!; s.fix(a.id); s.trigger('power', 'cloud:aws:us-east-1'); s.trigger('ransom', 'cloud:aws:eu-central-1')
  const planned = s.plan(now); for (const [k, id] of [['ddos', 'ix:ix:de-cix-frankfurt'], ['hack', 'cloud:aws:us-west-2'], ['hijack', 'cloud:aws:sa-east-1'], ['supply', 'cloud:aws:ap-south-1'], ['botnet', 'cloud:aws:ca-central-1']] as const) s.trigger(k, id)
  const plan = buildNotes(s, planned, DEFAULTS.notify, now); expect(plan.notes.length).toBeGreaterThan(10); expect(plan.tracks.filter(t => t.atk).length).toBeGreaterThan(8)
  const press: NativeAction[] = plan.tracks.slice(0, 40).flatMap((t, k) => [{ id: t.id, at: t.at + (k % 7) * 400000, act: 'fix' as const }, ...(k % 2 ? [{ id: t.id, at: t.at + 200000 + k * 90000, act: 'by' as const }] : [])])
  const courses = plan.tracks.slice(0, 80).map(t => { const f = press.find(p => p.id === t.id && p.act === 'fix'), b = press.find(p => p.id === t.id && p.act === 'by'); return { id: t.id, ...course(t, t.start || (f ? Math.min(Math.max(f.at, t.at), t.at + t.duty) : 0), t.by || (b ? Math.min(Math.max(b.at, t.at), t.at + t.dutyBy) : 0)) } })
  const nums = [0, 7, 999, 1240, 99999, 100000, 150400, 999499, 999500, 1e6, 3.1e6, 8.44e6, 99.96e6, 123456789, 999.6e6, 4.812e9].map(v => [v, big(v)]), ms = [900, 59000, 61000, 600000, 3661000, 7200000, 90000000, 86400000 * 5, 86400000 * 21 + 5e6].map(v => [v, duration(v), roughly(v)])
  mkdirSync('android/app/src/test/resources', { recursive: true }); writeFileSync('android/app/src/test/resources/fixture.json', JSON.stringify({ plan, press, courses, nums, ms, counts: plan.tracks.slice(0, 20).map(noteCounts) }))
})
