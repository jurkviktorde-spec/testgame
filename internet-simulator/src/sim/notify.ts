import { APP_IDX } from '../data/apps'
import { actMs, ATK, courseOf, dutyAct, quickMs, threat } from './attacks'
import { big, duration } from './format'
import { MIN, repairEnd } from './repair'
import type { NotifySettings } from './settings'
import type { Sim } from './sim'
import { hitLine, placeOf, threatLine, VERB } from './sites'
import type { AttackKind, Incident, PlannedIncident } from './types'

/**
 * Everything the Android side needs to know about one incident. Times are wall clock ms, durations are ms.
 * From these numbers the native code follows the repair exactly like the simulation does: see `course`.
 */
export interface Track {
  id: string; at: number; title: string; short: string; text: string; place: string; people: number; devices: number; servers: number; towers?: number /* cell towers of the player's provider */; phones?: 1 /* trouble of the player's phones: no servers and no towers */
  duty: number; dutyBy: number; byMs: number; bk: number; stages: { n: string; ms: number }[]; start: number; by: number; mine: boolean
  lat: number; lon: number; line: number[]
  atk?: AtkTrack
  sites: string /* the most noticeable sites in one line */; fav: FavHit[]
}
/** An attack: all that is needed to tell when it is beaten off after a press, see `course`. Durations count from the beginning of the attack. */
export interface AtkTrack { act: 'repel' | 'isolate'; ms: number /* from the order until the attackers are out */; hurt: number /* from here on things have to be repaired, -1 = never */; stop: number /* it ends by itself */; tail: number; inf: number[]; rec: number; quick: number; over: number; end: number /* moments without a press */; level: number }
/** A favourite site with its own notifications that this incident hits. `ok`: it recovers with the detour, not with the repair. */
export interface FavHit { a: string; n: string; s: string; ok: boolean }
export interface Note { id: number; at: number; tracks: number[] }
export interface NotePlan { v: 1; planId: string; savedAt: number; skew: number /* how far the clock of the phone was turned when the plan was made, see clock.ts */; set: NotifySettings; tracks: Track[]; notes: Note[]; hold: string[] /* sites that stay broken by the player's own hand */ }

export const GROUP_MS = 20 * MIN
const NOTES_MAX = 100
export function noteCounts(x: { servers: number; devices: number; people: number }) { return `Серверов: ${big(x.servers)} · Устройств: ${big(x.devices)} · Людей: ${big(x.people)}` }
export function inQuiet(ms: number, from: number, to: number): boolean { const d = new Date(ms), m = d.getHours() * 60 + d.getMinutes(); return from === to ? false : from < to ? m >= from && m < to : m >= from || m < to }

export function trackOf(sim: Sim, i: Incident, shift: number): Track {
  const cable = sim.w.cable(i.target), line: number[] = []
  if (cable && i.seg >= 0) { const q = cable.segs[i.seg].p, step = Math.max(1, Math.ceil(q.length / 2 / 50)) * 2; for (let k = 0; k < q.length; k += step) line.push(q[k], q[k + 1]); line.push(q[q.length - 2], q[q.length - 1]) }
  const hits = sim.sites.ofIncidentHits(i), bells = sim.s.bells ?? [], fav = bells.length && !i.atk ? hits.filter(h => bells.includes(h.id) && h.world > 0).map(h => ({ a: h.id, n: h.name, s: VERB[h.world] + placeOf(h), ok: sim.sites.backByDetour(i, h.i) })) : []
  return { id: i.id, at: i.at + shift, title: i.title, short: sim.name(i.target), text: i.text, place: i.place, people: i.impact.people, devices: i.impact.devices, servers: i.impact.servers, duty: i.duty, dutyBy: i.dutyBy, byMs: i.byMs, bk: i.bk, stages: i.stages.map(s => ({ n: s.name, ms: s.ms })), start: i.start ? i.start + shift : 0, by: i.by ? i.by + shift : 0, mine: !!(i.byPlayer || i.byPlayerBy), ...(i.atk ? { atk: atkOf(i, shift) } : {}), lat: +i.lat.toFixed(3), lon: +i.lon.toFixed(3), line, sites: i.atk ? threatLine(hits) : hitLine(hits), fav }
}
const WAIT = 45 * MIN
function atkOf(i: Incident, shift: number): AtkTrack {
  const a = i.atk!, def = ATK[i.kind as AttackKind], act = def.acts.repel ? 'repel' : 'isolate', c = courseOf(i), own = !i.start && c.over > i.at + i.duty ? courseOf({ kind: i.kind, r: i.r, at: i.at, atk: { ...a, acts: { ...a.acts, [dutyAct(i)]: i.at + i.duty } } }) : c, hurt = c.stage.find(x => x[1] === 3)
  return { act, ms: actMs(i, act), hurt: a.rec && hurt ? hurt[0] - i.at : -1, stop: c.over - i.at, tail: c.end - c.over, inf: c.hits.filter(t => t < Infinity).map(t => t - i.at), rec: Math.round(a.rec * (a.acts.trace ? 0.85 : 1)), quick: Math.round(quickMs(a)), over: own.over + shift, end: own.end + shift, level: threat(i.impact.people) }
}
/** The course of a repair as the native side calculates it: when people come back and when everything works. */
export function course(t: Track, start = t.start, by = t.by) {
  const x = t.atk
  if (x) {
    if (t.start || !start || start >= t.at + t.duty) return { start: t.start || t.at + t.duty, by: x.over, back: x.over, end: x.end }
    const p = start - t.at, cut = x.act === 'isolate', out = Math.min(x.stop, p + x.ms), last = cut ? Math.min(p, out) : out
    const tEnd = x.hurt >= 0 && last >= x.hurt ? Math.round(out + WAIT + x.rec * (1 + x.inf.filter(v => v < last).length * 0.06) * (cut ? 0.7 : 1)) : out + (out === x.stop ? x.tail : x.quick)
    return { start, by: t.at + out, back: t.at + out, end: t.at + Math.round(tEnd) }
  }
  const s = start || t.at + t.duty, b = by || t.at + t.dutyBy, end = s + t.stages.reduce((a, x) => a + x.ms, 0), back = b + t.byMs
  return { start: s, by: b, back: back < end ? back : end, end }
}
/** Which incidents become notifications: size filter, quiet hours, grouping. The daily limit is applied when a notification is shown. */
export function buildNotes(sim: Sim, planned: PlannedIncident[], set: NotifySettings, realNow: number, own: (until: number, shift: number) => Track[] = () => []): NotePlan {
  const shift = realNow - sim.s.time, tracks: Track[] = sim.s.incidents.map(i => trackOf(sim, i, shift)), notes: Note[] = [], bells = (sim.s.bells ?? []).length
  if (set.on) for (const p of planned) {
    if (notes.length >= NOTES_MAX || tracks.length >= NOTES_MAX * 2) break
    const at = p.at + shift; if (at < realNow) continue
    // a favourite site has its own notifications, so its incidents are kept even when they are too small for an ordinary one
    const silent = (set.onlyBig && p.impact.people < 1e6) || (set.quiet && inQuiet(at, set.quietFrom, set.quietTo)); if (silent && !bells) continue
    const track = trackOf(sim, sim.make(p, true), shift); if (silent && !track.fav.length) continue
    tracks.push(track); if (silent) continue; const last = notes[notes.length - 1]
    if (last && at - last.at < GROUP_MS && last.tracks.length < 6) last.tracks.push(tracks.length - 1); else notes.push({ id: 1000 + notes.length, at, tracks: [tracks.length - 1] })
  }
  if (set.on) for (const k of own(planned.length ? planned[planned.length - 1].at : sim.s.time + 14 * 86400000, shift)) {
    if (k.at < realNow) { tracks.push(k); continue } if (tracks.length >= NOTES_MAX * 2 || k.people < 50 || (set.onlyBig && k.people < 1e6) || (set.quiet && inQuiet(k.at, set.quietFrom, set.quietTo))) continue
    tracks.push(k); const near = notes.find(n => Math.abs(n.at - k.at) < GROUP_MS && n.tracks.length < 6); if (near) near.tracks.push(tracks.length - 1); else notes.push({ id: 0, at: k.at, tracks: [tracks.length - 1] })
  }
  notes.sort((a, b) => a.at - b.at).splice(NOTES_MAX); notes.forEach((n, i) => (n.id = 1000 + i))
  return { v: 1, planId: sim.s.planId, savedAt: realNow, skew: sim.s.skew ?? 0, set, tracks, notes, hold: heldSites(sim) }
}
/** Sites that will not recover by themselves: the player has switched off or broken something under them. */
function heldSites(sim: Sim): string[] {
  const now = sim.sites.now()
  return (sim.s.bells ?? []).filter(a => { const i = APP_IDX.get(a); return i !== undefined && now[i].world > 0 && sim.sites.causes(i).some(c => (c.kind === 'off' && !(c.ids ?? []).every(id => sim.s.offs[id]?.up)) || (c.kind === 'break' && c.score > 0)) })
}
export const leftText = (ms: number) => `осталось около ${duration(roughly(ms))}`
/** Nobody needs the minutes of a repair that lasts for weeks. */
export function roughly(ms: number) { return ms > 2 * 86400000 ? Math.round(ms / 86400000) * 86400000 : ms > 6 * 3600000 ? Math.round(ms / 3600000) * 3600000 : ms > 3600000 ? Math.round(ms / 600000) * 600000 : Math.max(MIN, Math.round(ms / MIN) * MIN) }
export { repairEnd }
