import { big, duration } from './format'
import { MIN, repairEnd } from './repair'
import type { NotifySettings } from './settings'
import type { Sim } from './sim'
import type { Incident, PlannedIncident } from './types'

/**
 * Everything the Android side needs to know about one incident. Times are wall clock ms, durations are ms.
 * From these numbers the native code follows the repair exactly like the simulation does: see `course`.
 */
export interface Track {
  id: string; at: number; title: string; short: string; text: string; place: string; people: number; devices: number; servers: number
  duty: number; dutyBy: number; byMs: number; bk: number; stages: { n: string; ms: number }[]; start: number; by: number; mine: boolean
  lat: number; lon: number; line: number[]
}
export interface Note { id: number; at: number; tracks: number[] }
export interface NotePlan { v: 1; planId: string; savedAt: number; set: NotifySettings; tracks: Track[]; notes: Note[] }

export const GROUP_MS = 20 * MIN
const NOTES_MAX = 100
export function noteCounts(x: { servers: number; devices: number; people: number }) { return `Серверов: ${big(x.servers)} · Устройств: ${big(x.devices)} · Людей: ${big(x.people)}` }
export function inQuiet(ms: number, from: number, to: number): boolean { const d = new Date(ms), m = d.getHours() * 60 + d.getMinutes(); return from === to ? false : from < to ? m >= from && m < to : m >= from || m < to }

export function trackOf(sim: Sim, i: Incident, shift: number): Track {
  const cable = sim.w.cable(i.target), line: number[] = []
  if (cable && i.seg >= 0) { const q = cable.segs[i.seg].p, step = Math.max(1, Math.ceil(q.length / 2 / 50)) * 2; for (let k = 0; k < q.length; k += step) line.push(q[k], q[k + 1]); line.push(q[q.length - 2], q[q.length - 1]) }
  return { id: i.id, at: i.at + shift, title: i.title, short: sim.name(i.target), text: i.text, place: i.place, people: i.impact.people, devices: i.impact.devices, servers: i.impact.servers, duty: i.duty, dutyBy: i.dutyBy, byMs: i.byMs, bk: i.bk, stages: i.stages.map(s => ({ n: s.name, ms: s.ms })), start: i.start ? i.start + shift : 0, by: i.by ? i.by + shift : 0, mine: !!(i.byPlayer || i.byPlayerBy), lat: +i.lat.toFixed(3), lon: +i.lon.toFixed(3), line }
}
/** The course of a repair as the native side calculates it: when people come back and when everything works. */
export function course(t: Track, start = t.start, by = t.by) {
  const s = start || t.at + t.duty, b = by || t.at + t.dutyBy, end = s + t.stages.reduce((a, x) => a + x.ms, 0), back = b + t.byMs
  return { start: s, by: b, back: back < end ? back : end, end }
}
/** Which incidents become notifications: size filter, quiet hours, grouping. The daily limit is applied when a notification is shown. */
export function buildNotes(sim: Sim, planned: PlannedIncident[], set: NotifySettings, realNow: number): NotePlan {
  const shift = realNow - sim.s.time, tracks: Track[] = sim.s.incidents.map(i => trackOf(sim, i, shift)), notes: Note[] = []
  if (set.on) for (const p of planned) {
    if (notes.length >= NOTES_MAX) break
    const at = p.at + shift; if (at < realNow || (set.onlyBig && p.impact.people < 1e6) || (set.quiet && inQuiet(at, set.quietFrom, set.quietTo))) continue
    tracks.push(trackOf(sim, sim.make(p, true), shift)); const last = notes[notes.length - 1]
    if (last && at - last.at < GROUP_MS && last.tracks.length < 6) last.tracks.push(tracks.length - 1); else notes.push({ id: 1000 + notes.length, at, tracks: [tracks.length - 1] })
  }
  return { v: 1, planId: sim.s.planId, savedAt: realNow, set, tracks, notes }
}
export const leftText = (ms: number) => `осталось около ${duration(roughly(ms))}`
/** Nobody needs the minutes of a repair that lasts for weeks. */
export function roughly(ms: number) { return ms > 2 * 86400000 ? Math.round(ms / 86400000) * 86400000 : ms > 6 * 3600000 ? Math.round(ms / 3600000) * 3600000 : ms > 3600000 ? Math.round(ms / 600000) * 600000 : Math.max(MIN, Math.round(ms / MIN) * MIN) }
export { repairEnd }
