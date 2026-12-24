import raw from '../data/operators.json'
import world from '../data/world.json'
import { hash01 } from '../sim/rng'
import type { Country } from '../sim/types'
import type { Aud, Market, Rival, StationKind, Tariff } from './types'

export interface OpMob { n: string; t: string; s: number; m?: number; d?: string; e?: 1 }
export interface OpFix { n: string; s: number; k: string; e?: 1 }
export interface CountryOps { cur: string; rate: number; mob: OpMob[]; fix: OpFix[]; bb: number; mp: number; hl: number; hh: number; gb?: number; be?: 1; full?: 1; chk?: Partial<Record<'m' | 'f', [string, string, string]>> }
export const OPS = (raw as unknown as { c: Record<string, CountryOps> }).c, OPS_AT = (raw as { at: string }).at
const C = new Map((world as unknown as { countries: Country[] }).countries.map(c => [c.cc, c]))
export const countryOf = (cc: string) => C.get(cc)!
const SIGN: Record<string, string> = { EUR: '€', USD: '$', GBP: '£', RUB: '₽', JPY: '¥', CNY: '¥', INR: '₹', KRW: '₩', TRY: '₺', UAH: '₴', KZT: '₸', PLN: 'zł', CZK: 'Kč', CHF: 'CHF', VND: '₫', NGN: '₦', ILS: '₪', BRL: 'R$', PHP: '₱', GEL: '₾', AZN: '₼', AMD: '֏', BYN: 'Br', THB: '฿' }
export const curSign = (cc: string) => SIGN[OPS[cc].cur] ?? OPS[cc].cur
/** A round price near this one, as shops write it. */
export function nicePrice(v: number): number { if (v <= 0) return 0; const p = 10 ** Math.floor(Math.log10(v)), k = v / p, r = p >= 100 ? p / 20 : p >= 10 ? 0.5 : p >= 1 ? 0.1 : p / 20; return +(Math.round((k * p) / r) * r).toFixed(2) }
/** People who can have a mobile contract, homes that can have a line. */
export const mobileMarket = (cc: string, pop: number) => pop * Math.max(0.3, Math.min(1, countryOf(cc).share / 100 + 0.08))
export const homeMarket = (cc: string) => Math.max(50, OPS[cc].hl * 1.06)
export const costLevel = (cc: string) => Math.max(0.16, Math.min(1.25, (OPS[cc].mp / 20) ** 0.75))

/** Which frequencies are sold in this country. Region 2 is America; 600, 850 and 1900 MHz are used there. */
export function bandsOf(cc: string): number[] { const c = countryOf(cc).cont; return c === 'NA' || c === 'SA' ? [600, 700, 850, 1700, 1900, 2500, 3500] : ['JP', 'KR', 'TW', 'AU', 'NZ', 'HK', 'SG'].includes(cc) ? [700, 850, 900, 1800, 2100, 2600, 3500] : [700, 800, 900, 1800, 2100, 2600, 3500] }
export const WIDTHS: Record<number, number[]> = { 600: [5, 10], 700: [5, 10], 800: [5, 10], 850: [5, 10], 900: [5, 10], 1700: [10, 15, 20], 1800: [10, 15, 20], 1900: [10, 15, 20], 2100: [5, 10, 15, 20], 2500: [20, 40, 60], 2600: [10, 20, 40], 3500: [40, 80, 100] }
const NO2 = new Set('AU CL CN CO HK IS JP KR MO MX NZ SG CH TW AE US VN PR VI VE'.split(' ')), NO3 = new Set('AU AT BE CN CZ DK EE FI DE GR HU IS IN ID IT JP LV LT LU MO MY NL NZ NO PH PL PT QA RO SA SG SK SI KR SE TW GB US PR VI PK HR ES'.split(' '))
/** Networks that are still switched on in the country. */
export const techsOf = (cc: string): (2 | 3 | 4 | 5)[] => [...(NO2.has(cc) ? [] : [2 as const]), ...(NO3.has(cc) ? [] : [3 as const]), 4, 5]
export interface LicenceRule { way: string; years: number; note: string }
export function licenceRule(cc: string): LicenceRule {
  const c = countryOf(cc); if (cc === 'US') return { way: 'Аукцион Федеральной комиссии по связи', years: 15, note: 'Лицензии продаются по районам, здесь для простоты сразу на всю страну' }
  if (cc === 'JP') return { way: 'Конкурс планов: государство само распределяет частоты', years: 5, note: 'Платят не за покупку, а ежегодно за пользование' }
  if (cc === 'CN') return { way: 'Частоты раздаёт государство', years: 10, note: 'В жизни их получают только государственные операторы' }
  if (cc === 'DE') return { way: 'Аукцион Федерального сетевого агентства', years: 15, note: 'С покупкой связаны требования по покрытию дорог и сёл' }
  return c.cont === 'EU' ? { way: 'Аукцион регулятора', years: 15, note: 'По правилам ЕС и соседних стран право действует не меньше 15 лет, обычно с обязательством покрыть большую часть жителей' } : { way: c.dev > 2.3 ? 'Аукцион регулятора' : 'Лицензия регулятора', years: 15, note: 'Условия упрощены: в игре лицензия выдаётся сразу' }
}
/** Price of the right to a frequency for the whole country, USD (estimate: price of one MHz per person). */
export const licencePrice = (cc: string, f: number) => Math.round(countryOf(cc).pop * (f < 1000 ? 0.45 : f < 3000 ? 0.2 : 0.07) * (f < 1000 ? 10 : f < 3000 ? 20 : 80) * costLevel(cc) * 0.7)

export const GB_NEED = [35, 14, 4, 22, 55, 25], PRICE_FEEL = [3.2, 2.6, 2.2, 1.8, 1.9, 1.1], MOVE = [0.05, 0.022, 0.011, 0.04, 0.035, 0.016], GROUP_SHARE = [0.13, 0.37, 0.2, 0.08, 0.1, 0.12]
const AUD_FIT: Record<Aud, number[]> = { all: [1, 1, 1, 1, 1, 1], family: [0.05, 1.35, 0.3, 0.1, 0.1, 0], youth: [1.5, 0, 0, 0.35, 0.8, 0], business: [0, 0, 0, 0.15, 0, 1.6], prepaid: [1, 0.5, 1.2, 1.4, 0.7, 0.2] }
export const fits = (t: Tariff, g: number) => AUD_FIT[t.aud][g]
/** What people consider a normal price for such a tariff in this country, local currency a month. */
export function fair(cc: string, t: Pick<Tariff, 'k' | 'gb' | 'sp' | 'hs' | 'min' | 'sms' | 'roam' | 'term' | 'aud' | 'tv' | 'ip' | 'router'>, bundle = 0): number {
  const o = OPS[cc]; let m = 0, h = 0
  if (t.k !== 'h') { const gb = t.gb || 160; m = o.mp * (0.35 + 0.148 * Math.log2(1 + gb)) * (t.sp && t.sp < 30 ? 0.72 + t.sp / 110 : 1) * (t.min === 0 ? 0.9 : t.min < 0 ? 1.04 : 1) * (1 + Math.min(0.12, t.roam * 0.008)) * (t.term >= 24 ? 0.93 : t.term >= 12 ? 0.97 : 1) * ({ all: 1, family: 0.88, youth: 0.82, business: 1.3, prepaid: 0.92 }[t.aud]) }
  if (t.k !== 'm') h = o.bb * (0.6 + 0.15 * Math.log2(1 + t.hs / 25)) * (1 + (t.tv ? 0.14 : 0) + (t.ip ? 0.05 : 0) + (t.router ? 0.05 : 0)) * (t.term >= 24 ? 0.95 : 1) * (t.aud === 'business' ? 1.4 : 1)
  return (m + h) * (t.k === 'b' ? 1 - bundle : 1) * o.rate
}
/** Tariffs like this one that the rivals sell. */
export function similar(cc: string, m: Market, t: Tariff): { nm: string; pr: number; note: string }[] { const base = fair(cc, { ...t, aud: 'all' }); return (t.k === 'h' ? m.fix : m.mob).filter(r => !/^(мест|друг|вирт)/.test(r.nm)).slice(0, 5).map(r => ({ nm: r.nm, pr: nicePrice(base * r.p * (r.promo ? 0.85 : 1)), note: r.promo ? 'идёт акция' : '' })) }

export const STATION: Record<StationKind, { name: string; capex: number; rent: number; watt: number }> = { roof: { name: 'Станция на крыше', capex: 46000, rent: 850, watt: 3200 }, mast: { name: 'Мачта', capex: 135000, rent: 520, watt: 3600 }, cow: { name: 'Временная вышка на грузовике', capex: 9000, rent: 6000, watt: 4000 } }
export const HOME: Record<string, { name: string; short: string; speed: number; per: number /* USD for a home passed */; rel: number /* faults per year on a line */; reach: number /* km to the node */; note: string }> = {
  f: { name: 'Оптика до квартиры', short: 'оптика', speed: 1000, per: 520, rel: 0.12, reach: 20, note: 'Самая быстрая и надёжная, но её дольше всего прокладывать' },
  c: { name: 'Кабель телевидения', short: 'кабельное ТВ', speed: 500, per: 260, rel: 0.3, reach: 12, note: 'Быстро, но вечером скорость делят соседи' },
  d: { name: 'DSL по телефонной линии', short: 'DSL', speed: 100, per: 90, rel: 0.4, reach: 3, note: 'Дёшево: провода уже есть. Чем дальше от узла, тем медленнее' },
  w: { name: 'Интернет по 4G и 5G', short: '4G/5G', speed: 200, per: 12, rel: 0.35, reach: 10, note: 'Без проводов, но нагружает ваши вышки' },
  s: { name: 'Спутник', short: 'спутник', speed: 150, per: 5, rel: 0.5, reach: 2000, note: 'Работает везде, даже без дорог. Задержка выше, в дождь медленнее' },
}
/** What the coverage of a real operator probably is: from its place in the country and the wealth of the country. An estimate. */
function rival(cc: string, n: string, s: number, k: string, i: number, x: Partial<Rival>, t: number): Rival { const c = countryOf(cc), r = hash01(cc + n), rich = Math.max(0, Math.min(1, (c.dev - 1.5) / 2)); return { nm: n, s, p: 1 + (0.08 - i * 0.05) + (r - 0.5) * 0.1, q: Math.min(0.96, 0.62 + rich * 0.22 + s / 400 + (r - 0.5) * 0.06), cov: Math.min(0.995, 0.72 + rich * 0.24 + s / 500), c5: Math.min(0.97, rich * 0.75 + s / 300) * (k.includes('5') ? 1 : 0), promo: 0, bad: 0, next: t + (0.6 + hash01(n + cc) * 6) * 86400000, t: k, k: '', ...x } }
export function newMarket(cc: string, t: number): Market { const o = OPS[cc]; return { at: t, mob: o.mob.map((m, i) => rival(cc, m.n, m.s, m.t, i, { ...(m.d ? { d: m.d } : {}), ...(m.m ? { m: m.m } : {}), ...(m.e ? { e: 1 as const } : {}) }, t)), fix: o.fix.map((m, i) => rival(cc, m.n, m.s, '', i, { k: m.k, ...(m.e ? { e: 1 as const } : {}) }, t)) } }
