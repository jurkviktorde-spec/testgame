import { APPS } from '../data/apps'
import { km } from './geo'
import type { Cls } from './load'
import { isWater } from './searoute'
import type { Country, Mine, NetNode, Preset } from './types'
import type { World } from './world'

/** Small objects of the player: they stand and work at once. The figures are honest: two racks help a city, they do not replace a cloud region. */
export const PRESETS: Record<Preset, { name: string; hint: string; use: string /* what people do with it, see load.ts */; relieves: Cls[]; kinds: string[] /* sorts of sites that become faster nearby */; each: number /* how many people one full rack serves, thousands */ }> = {
  sites: { name: 'Сайты', hint: 'Держит страницы рядом с людьми', use: 'social', relieves: ['srv', 'cdn'], kinds: ['social', 'news', 'wiki', 'shop', 'travel'], each: 100 },
  video: { name: 'Видео-кэш', hint: 'Раздаёт популярные видео без дальней дороги', use: 'video', relieves: ['cdn', 'ix'], kinds: ['video', 'stream', 'short', 'music'], each: 40 },
  mail: { name: 'Почта', hint: 'Письма, файлы и рабочие чаты', use: 'mail', relieves: ['srv'], kinds: ['mail', 'drive', 'tool', 'meet', 'chat'], each: 120 },
  games: { name: 'Игры', hint: 'Меньше лагов у игроков поблизости', use: 'games', relieves: ['srv', 'ix'], kinds: ['game'], each: 25 },
  ai: { name: 'ИИ', hint: 'Отвечает на вопросы, греется сильнее всех', use: 'ai', relieves: ['srv'], kinds: ['ai', 'search'], each: 8 },
  dns: { name: 'DNS', hint: 'Подсказывает адреса сайтов, чуть ускоряет всё', use: 'search', relieves: ['dns'], kinds: APPS.map(a => a.kind).filter((k, i, l) => l.indexOf(k) === i), each: 200 },
  guard: { name: 'Защита от атак', hint: 'Отсеивает мусорные запросы у соседей в радиусе 800 км', use: 'search', relieves: ['cdn'], kinds: ['shop', 'pay', 'dev'], each: 60 },
}
export const PRESET_IDS = Object.keys(PRESETS) as Preset[]
export const SIZES = [{ name: 'Сервер', srv: 1, k: 0.03 }, { name: 'Стойка', srv: 40, k: 1 }, { name: 'Две стойки', srv: 80, k: 2 }] as const
export const MINE_MAX = 200
/** Share of the attack on its neighbours that a protective object takes away. */
export const GUARD_K = [0.06, 0.25, 0.4], GUARD_KM = 800
/** People online that the object can serve at the same time. */
export const room = (m: Mine) => PRESETS[m.preset].each * 1000 * SIZES[m.size].k
/** Weight of every country for an object: the share of its people who live near enough. */
export function around(w: World, n: NetNode): [number, number][] {
  const r = n.mine!.preset === 'dns' ? 700 : 260, far = (c: Country) => km(n.lat, n.lon, c.lat, c.lon) > 5200, out: [number, number][] = []
  w.data.countries.forEach((c, i) => { if (far(c)) return; let v = 0, s = 0; for (const [x, k] of c.sites) { const S = w.sites[x]; v += k * Math.exp(-km(n.lat, n.lon, S.lat, S.lon) / r); s += k } if (!s) { v = Math.exp(-km(n.lat, n.lon, c.lat, c.lon) / r); s = 1 } if (v / s > 0.0005) out.push([i, (v / s) * (n.mine!.link === 'sat' ? 0.35 : 0.8)]) })
  return out
}
/** Where a new object is connected: the nearest network, or a satellite if there is none within reach. */
export function spot(w: World, lat: number, lon: number): { s: number; link: Mine['link']; place: string; cc: string; far: number; sea: boolean } {
  let b = 0, d = Infinity; w.data.sites.forEach((s, i) => { const x = km(s.lat, s.lon, lat, lon); if (x < d) { d = x; b = i } }); const S = w.data.sites[b], sea = d > 60 && isWater(lat, lon)
  return { s: b, link: sea || d > 400 ? 'sat' : 'land', place: d < 45 ? S.name : sea ? `Море, до ${S.name} ${Math.round(d)} км` : `Рядом с ${S.name}, ${Math.round(d)} км`, cc: S.cc, far: d, sea }
}
