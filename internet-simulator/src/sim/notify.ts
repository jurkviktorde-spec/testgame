import { big, duration } from './format'
import { EMOJI } from './kinds'
import type { NotifySettings } from './settings'
import { BG_AUTO, BG_FIX } from './sim'
import type { PlannedIncident } from './types'
import type { Sim } from './sim'

/** One incident inside a notification. All times are wall clock milliseconds; durations are in milliseconds. */
export interface NoteItem { id: string; at: number; title: string; short: string; text: string; place: string; people: number; devices: number; servers: number; autoMs: number; fixMs: number; lat: number; lon: number; line: number[] }
export interface Note { id: number; at: number; items: NoteItem[] }
export interface NotePlan { planId: string; notes: Note[]; sound: boolean; vibrate: boolean }

export const GROUP_MS = 20 * 60000
export function noteCounts(x: { servers: number; devices: number; people: number }) { return `Серверов: ${big(x.servers)} · Устройств: ${big(x.devices)} · Людей: ${big(x.people)}` }
export function inQuiet(ms: number, from: number, to: number): boolean { const d = new Date(ms), m = d.getHours() * 60 + d.getMinutes(); return from === to ? false : from < to ? m >= from && m < to : m >= from || m < to }
const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` }

/** Chooses which planned incidents turn into notifications: filter, quiet hours, grouping, daily limit. */
export function buildNotes(sim: Sim, planned: PlannedIncident[], set: NotifySettings, realNow: number, postedToday: number): NotePlan {
  const shift = realNow - sim.s.time, notes: Note[] = [], perDay = new Map<string, number>([[dayKey(realNow), postedToday]])
  if (set.on) for (const p of planned) {
    const at = p.at + shift
    if (set.onlyBig && p.impact.people < 1e6) continue
    if (set.quiet && inQuiet(at, set.quietFrom, set.quietTo)) continue
    const i = sim.make(p, true), cable = sim.w.cable(p.target)
    let line: number[] = []
    if (cable && p.seg >= 0) { const q = cable.segs[p.seg].p, step = Math.max(1, Math.ceil(q.length / 2 / 60)) * 2; for (let k = 0; k < q.length; k += step) line.push(q[k], q[k + 1]); line.push(q[q.length - 2], q[q.length - 1]) }
    const item: NoteItem = { id: p.id, at, title: i.title, short: sim.name(p.target), text: i.text, place: i.place, people: p.impact.people, devices: p.impact.devices, servers: p.impact.servers, autoMs: i.autoS * 1000 * BG_AUTO, fixMs: i.fixS * 1000 * BG_FIX * sim.methods(i)[0].dur, lat: +i.lat.toFixed(3), lon: +i.lon.toFixed(3), line }
    const last = notes[notes.length - 1]
    if (last && at - last.items[0].at < GROUP_MS && last.items.length < 6) { last.items.push(item); continue }
    const k = dayKey(at), n = perDay.get(k) ?? 0; if (n >= set.maxPerDay) continue
    perDay.set(k, n + 1); notes.push({ id: 1000 + notes.length, at, items: [item] })
  }
  return { planId: sim.s.planId, notes, sound: set.sound, vibrate: set.vibrate }
}
/** Text of a notification; the Kotlin side builds exactly the same strings (covered by a shared fixture test). */
export function noteTitle(n: Note) { return n.items.length === 1 ? `🔴 ${n.items[0].title}` : `🔴 Сбоев подряд: ${n.items.length}` }
export function noteDone(n: Note, ms: number) { const p = n.items.reduce((s, x) => s + x.people, 0); return `Сбой длился ${duration(ms)}. Связь вернули: ${big(p)} чел.` }
export { EMOJI }
