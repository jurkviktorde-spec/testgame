import { courseOf, valueAt } from './attacks'
import { km } from './geo'
import { KINDS, type Method } from './kinds'
import { hash01 } from './rng'
import { shipTo } from './searoute'
import type { CrewRoute, Impact, Incident, NodeState, Stage } from './types'
import type { World } from './world'

export const MIN = 60000, HOUR = 3600000, DAYMS = 86400000
export const SHIP_KMH = 22 // about 12 knots, an ordinary cruising speed for a cable ship
const ROAD_KMH = 60

const WHY: Record<string, string[]> = {
  locate: ['Обрыв оказался дальше, чем показали приборы'], load: ['Ждём разрешение на работы в этих водах', 'Нужного запасного кабеля не было на складе'], sail: ['Встречный ветер, судно идёт медленнее'], weather: ['Шторм, судно ждёт'], lift: ['Кабель глубоко в иле, цепляем не с первого раза'], splice: ['Повреждён длинный участок, вставляем больше кабеля'],
  pack: ['Нужна редкая запчасть, ищем её'], drive: ['Пробки, бригада задерживается'], work: ['Работы оказалось больше, чем думали', 'Одна деталь не подошла, ждём другую'], build: ['Поставка стоек задерживается'], find: ['Причина спряталась глубже, чем казалось'], test: ['Проверка нашла ещё одну проблему, исправляем'], on: ['Часть серверов не запустилась с первого раза'],
}
export const SEASON_RISK = (lat: number, t: number) => { const winter = Math.cos(((new Date(t).getUTCMonth() + 0.5) / 12) * 2 * Math.PI) * (lat >= 0 ? 1 : -1); return Math.min(1, Math.max(0, (Math.abs(lat) - 15) / 45) * (0.55 + 0.45 * winter) + 0.12) }

/**
 * The full repair, stage by stage. It depends only on the incident and the chosen method, never on the game speed or on whether
 * the game is open, so a repair always ends at the same game time. `est` is what the crew expects, `ms` is what really happens.
 */
export function repairStages(w: World, i: Pick<Incident, 'id' | 'kind' | 'target' | 'at' | 'lat' | 'lon' | 'seg' | 'r'>, impact: Impact, method: Method, st: Pick<NodeState, 'redun' | 'staff' | 'racks'>, localHour: number, crews = 1): { stages: Stage[]; route: CrewRoute | null } {
  const def = KINDS[i.kind], u = (k: string) => hash01(`${i.r.toFixed(6)}:${i.id}:${k}`), [lo, hi] = def.hours, sea = method.crew === 'ship'
  let route: CrewRoute | null = null; const out: Stage[] = []
  const late = 1 + (1 - 0.72 ** (crews - 1)) // extra crews shorten the work itself, never the road or the weather
  const surprise = u('late') < 0.38 ? Math.floor(u('stage') * 97) : -1
  if (sea) {
    const s = shipTo(`${i.target}:${i.seg}`, i.lat, i.lon); route = { kind: 'ship', from: s.port, p: s.p, km: s.km }
    const risk = SEASON_RISK(i.lat, i.at), storm = u('storm') < risk
    const span = lo * (hi / lo) ** clamp(0.16 + 0.42 * u('len') + method.dur * 0.5 + (i.kind === 'quake' ? 0.05 : 0), 0.02, 0.8)
    for (const [id, name, share] of def.stages) {
      let est = share * span * HOUR, ms = est
      if (id === 'sail') est = ms = (s.km / SHIP_KMH) * HOUR + 3 * HOUR
      else if (id === 'weather') { est = 10 * HOUR; ms = storm ? (30 + 130 * u('days') * (0.5 + risk)) * HOUR : 5 * HOUR }
      else if (id !== 'on' && id !== 'test') { est /= late; ms /= late }
      out.push({ id, name, est, ms, ...(id === 'weather' && storm ? { why: WHY.weather[0] } : {}) })
    }
  } else {
    const size = Math.min(1, Math.max(0, Math.log10(Math.max(10, impact.servers)) - 2) / 4), night = localHour < 6 || localHour >= 22 ? 1 : 0
    const q = 0.1 + 0.5 * u('len') + 0.16 * size + 0.08 * night - 0.06 * (st.redun - 1) - 0.03 * Math.min(3, st.staff / 60) + method.dur
    const span = lo * (hi / lo) ** clamp(q, 0.03, 0.88) * HOUR
    if (method.crew === 'crew') route = roadTo(w, i, u('road'))
    for (const [id, name, share] of def.stages) {
      let est = share * span; if (id === 'drive') est = Math.min(span * 0.3, (0.3 + (route?.km ?? 20) / ROAD_KMH) * HOUR)
      if (method.crew !== 'crew' && (id === 'drive' || id === 'pack')) continue
      if (id === 'work' || id === 'build' || id === 'find') est /= late
      out.push({ id, name, est, ms: est })
    }
  }
  // sometimes one stage runs late (the forecast moves and the reason is explained), sometimes everything goes a little faster
  if (surprise >= 0) { const s = out[surprise % Math.max(1, out.length - 1)]; if (!s.why && s.id !== 'weather') { const l = WHY[s.id] ?? WHY.work; s.ms *= 1.35 + 0.9 * u('much'); s.why = l[Math.floor(u('why') * l.length)] } }
  // keep the total inside the realistic range whatever happened above
  let total = out.reduce((a, s) => a + s.ms, 0); const flex = out.filter(s => s.id !== 'sail'), fixed = total - flex.reduce((a, s) => a + s.ms, 0)
  const want = clamp(total, lo * HOUR * 1.01, hi * HOUR * 0.99)
  if (want !== total) { const k = Math.max(0.1, (want - fixed) / Math.max(1, total - fixed)); for (const s of flex) { s.ms *= k; s.est *= k } }
  for (const s of out) { s.ms = Math.max(1000, Math.round(s.ms)); s.est = Math.max(1000, Math.round(s.est)) }
  return { stages: out, route }
}
function roadTo(w: World, i: { lat: number; lon: number }, u: number): CrewRoute {
  // the crew comes from the nearest other city of the network that can be reached by land, otherwise from the suburbs
  let best = -1, bd = 260; w.sites.forEach((s, k) => { const d = km(s.lat, s.lon, i.lat, i.lon); if (d > 18 && d < bd) { bd = d; best = k } })
  if (best >= 0) { const s = w.sites[best]; return { kind: 'crew', from: s.name, p: [s.lat, s.lon, i.lat, i.lon], km: Math.round(bd * 1.3) } }
  const a = u * 6.283; return { kind: 'crew', from: 'соседний город', p: [i.lat + 0.35 * Math.sin(a), i.lon + (0.35 * Math.cos(a)) / Math.max(0.2, Math.cos(i.lat / 57.3)), i.lat, i.lon], km: 45 }
}
/** Minutes until traffic flows around the broken object, and the share of people it brings back. */
export function bypassPlan(i: Pick<Incident, 'kind' | 'id' | 'r'>, impact: Impact, demand: Float64Array): { ms: number; k: number } {
  const def = KINDS[i.kind], [a, b] = def.bypass, ms = Math.round((a + (b - a) * hash01(`${i.r}:${i.id}:by`)) * MIN)
  let k = 0, all = 0; for (const [c, p] of impact.by) { const cut = p / Math.max(1, demand[c]); k += p * (cut > 0.55 ? 0.22 : cut > 0.3 ? 0.5 : def.bk); all += p } // places with a single line have nowhere to go around
  return { ms, k: all ? +(k / all).toFixed(3) : def.bk }
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const ramp = (t: number, a: number, b: number) => (t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a))
export const repairEnd = (i: Incident) => (i.atk ? courseOf(i).end : i.start ? i.start + i.stages.reduce((s, x) => s + x.ms, 0) : 0)
const onStart = (i: Incident) => repairEnd(i) - i.stages[i.stages.length - 1].ms
/** Share of the hit people who are still without service. People and the hardware recover separately. */
export function lossAt(i: Incident, t: number): number { if (i.atk) { const c = courseOf(i); return valueAt(c, c.harm, t) } return (i.by ? 1 - i.bk * ramp(t, i.by + Math.round(i.byMs * 0.35), i.by + i.byMs) : 1) * (i.start ? 1 - ramp(t, onStart(i), repairEnd(i)) : 1) }
/** Share of the broken hardware that is still down; a bypass does not bring servers back. */
export function hwAt(i: Incident, t: number): number { if (i.atk) { const c = courseOf(i); return valueAt(c, c.hw, t) } return i.start ? 1 - ramp(t, onStart(i), repairEnd(i)) : 1 }
/** Every moment when the incident changes its behaviour, in order. The simulation stops exactly at these points. */
export function nextMoment(i: Incident, t: number): number {
  let n = Infinity; const see = (x: number) => { if (x > t && x < n) n = x }
  if (i.atk) { const c = courseOf(i); c.t.forEach(see); c.hits.forEach(see); see(c.found); see(c.clean); if (!i.start) see(i.at + i.duty); i.atk.own?.plan.forEach(p => { if (!i.atk!.acts[p[0]]) see(i.at + p[1]) }); return n }
  if (i.start) { let x = i.start; for (const s of i.stages) see((x += s.ms)) } else see(i.at + i.duty)
  if (i.by) { see(i.by + Math.round(i.byMs * 0.35)); see(i.by + i.byMs) } else see(i.at + i.dutyBy)
  return n
}
export interface Forecast { stage: number; name: string; frac: number; left: number; passed: number; progress: number; why?: string; late: number }
/** What the repair card shows: current stage, time passed and the crew's own estimate, which changes when a stage runs late. */
export function forecast(i: Incident, t: number): Forecast | null {
  if (i.atk) { const c = courseOf(i), all = c.end - i.at, k = Math.max(0, c.stage.filter(x => t >= x[0]).length - 1); return i.start ? { stage: k, name: t < c.over ? 'Отбиваем атаку' : 'Восстанавливаем работу', frac: 0, left: Math.max(0, c.end - t), passed: t - i.at, progress: Math.min(1, (t - i.at) / Math.max(1, all)), late: 0 } : null }
  if (!i.start) return null
  let x = i.start, k = 0; while (k < i.stages.length - 1 && t >= x + i.stages[k].ms) x += i.stages[k++].ms
  const s = i.stages[k], inside = t - x, known = !!s.why && inside > Math.min(s.est * 0.5, 3 * HOUR), cur = Math.max(s.ms * 0.02, (known ? s.ms : Math.max(s.est, inside * 1.02)) - inside)
  let left = cur, late = 0; for (let j = k + 1; j < i.stages.length; j++) left += i.stages[j].est; for (let j = 0; j <= k; j++) late += (j < k || known ? i.stages[j].ms : i.stages[j].est) - i.stages[j].est
  const passed = t - i.start; return { stage: k, name: s.name, frac: Math.min(1, inside / Math.max(1, known ? s.ms : Math.max(s.est, inside * 1.02))), left, passed, progress: passed / Math.max(1, passed + left), why: known ? s.why : undefined, late }
}
