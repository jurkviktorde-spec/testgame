import { hash01 } from './rng'
import type { Country } from './types'

const DAY = 86400000
// share of internet users who are online at a given local hour (estimate; evening peak, night minimum)
const CURVE = [0.27, 0.2, 0.16, 0.14, 0.14, 0.17, 0.24, 0.33, 0.4, 0.44, 0.46, 0.47, 0.48, 0.47, 0.46, 0.46, 0.47, 0.49, 0.52, 0.56, 0.6, 0.6, 0.52, 0.39]

export function activity(localHour: number, dow: number): number {
  const h = ((localHour % 24) + 24) % 24, i = Math.floor(h), f = h - i
  let v = CURVE[i] * (1 - f) + CURVE[(i + 1) % 24] * f
  if (dow === 0 || dow === 6) v *= h > 9 && h < 18 ? 1.07 : h >= 6 && h <= 9 ? 0.86 : 1.02
  return v
}

/** Month and day of a moment as one number: 1225 is 25 December. Asked for every country, so the last days are remembered. */
const dates = new Map<number, number>()
function dateOf(t: number): number { const n = Math.floor(t / DAY); let k = dates.get(n); if (k === undefined) { const d = new Date(t); if (dates.size > 50) dates.clear(); dates.set(n, (k = (d.getUTCMonth() + 1) * 100 + d.getUTCDate())) } return k }
/** Weekends and the holidays that change traffic almost everywhere. */
export function restDay(c: Country, t: number): boolean {
  const l = t + (c.tz[0]?.[0] ?? 0) * 3600000, w = (Math.floor(l / DAY) + 4) % 7; if (w === 0 || w === 6) return true
  const k = dateOf(l); return k === 101 || (c.cont !== 'AS' && (k === 1225 || k === 1226)) || (c.cont === 'EU' && k === 501)
}
export interface WorldEvent { day: number; name: string; cont: string; from: number; to: number; mul: number }
const EVENTS: [string, string][] = [
  ['Финал большого футбольного турнира', 'EU'], ['Финал чемпионата по киберспорту', 'AS'], ['Премьера долгожданного сериала', 'NA'], ['Большая онлайн-распродажа', 'AS'],
  ['Выход крупного обновления популярной игры', 'EU'], ['Трансляция космического запуска', 'NA'], ['Музыкальный фестиваль в прямом эфире', 'SA'], ['Финал кубка по крикету', 'AS'],
  ['Международный конкурс песни', 'EU'], ['Финал континентального кубка по футболу', 'AF'], ['Регбийный финал', 'OC'], ['Большой экзамен онлайн', 'AS'], ['Срочная новость облетела мир', 'EU'], ['Трансляция церемонии с красной дорожки', 'NA'], ['Вирусный ролик дня', 'SA'],
]
/** One possible large event per calendar day, derived from the date so that it needs no saved state. */
export function eventOfDay(day: number): WorldEvent | null {
  if (hash01('ev' + day) > 0.45) return null
  const [name, cont] = EVENTS[Math.floor(hash01('en' + day) * EVENTS.length)]
  const utc = { EU: 18, AS: 12, NA: 25, SA: 23, AF: 18, OC: 9 }[cont]! + Math.floor(hash01('eh' + day) * 2)
  return { day, name, cont, from: day * DAY + utc * 3600000, to: day * DAY + (utc + 3) * 3600000, mul: 1.1 + hash01('em' + day) * 0.16 }
}
export function currentEvent(t: number): WorldEvent | null {
  const d = Math.floor(t / DAY)
  for (const k of [d, d - 1]) { const e = eventOfDay(k); if (e && t >= e.from && t < e.to) return e }
  return null
}

/** People online in a country if nothing is broken. */
export function onlineDemand(c: Country, t: number, ev: WorldEvent | null = currentEvent(t)): number {
  let a = 0
  for (const [off, w] of c.tz) { const l = t + off * 3600000; a += w * activity((l % DAY) / 3600000, (Math.floor(l / DAY) + 4) % 7) }
  if (ev && ev.cont === c.cont) a *= 1 + (ev.mul - 1) * Math.sin((Math.PI * (t - ev.from)) / (ev.to - ev.from))
  if (dateOf(t) === 1231) a *= 1.06
  return c.pop * (c.share / 100) * a
}
