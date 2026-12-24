import { Cat, ChevronRight, Cloud, Crown, Heart, Leaf, Mountain, Radio, Rocket, Star, Sun, Wifi, Zap } from 'lucide-preact'
import type { ComponentChildren } from 'preact'
import { feel } from '../../app/client'
import type { Key } from '../../isp/engine'
import { big, int, pct } from '../../sim/format'
import type { IconT } from '../kit'
import { go, type LandView } from './state'

export const SIGNS: IconT[] = [Wifi, Radio, Zap, Star, Rocket, Cloud, Leaf, Crown, Heart, Mountain, Sun, Cat]
export const COLOURS = ['#57d3c3', '#4F86E8', '#a18cff', '#D55181', '#ff7a45', '#ffb347', '#8fce5a', '#e8f1f2']
export function Logo({ sign, col, size = 40 }: { sign: number; col: string; size?: number }) { const I = SIGNS[sign] ?? Wifi; return <span class="logo" style={{ background: col, width: size, height: size }}><I size={size * 0.58} strokeWidth={2.3} /></span> }
const comma = (v: number, d: number) => v.toFixed(d).replace('.', ',')
export const local = (v: number, cur: string) => `${Math.abs(v) >= 1000 ? big(v) : Number.isInteger(v) ? v : comma(v, 2)}\u00a0${cur}`
/** Money of the simulation is kept in dollars and shown in the currency of the country. */
export const cash = (usd: number, l: { rate: number; cur: string }) => `${usd < 0 ? '−' : ''}${local(Math.abs(Math.round(usd * l.rate)), l.cur)}`
export const mbit = (v: number) => (v >= 1000 ? `${comma(v / 1000, 1)}\u00a0Гбит/с` : `${v < 10 ? comma(v, 1) : int(v)}\u00a0Мбит/с`)
export const gbit = (v: number) => (v >= 1000 ? `${comma(v / 1000, 1)}\u00a0Тбит/с` : `${v < 10 ? comma(v, 1) : int(v)}\u00a0Гбит/с`)
export const share = (v: number) => (v > 0 && v < 0.0001 ? 'меньше 0,01%' : v < 0.01 ? `${comma(v * 100, 2)}%` : v < 0.1 ? `${comma(v * 100, 1)}%` : pct(v))
export const people = (v: number) => (v > 0 && v < 1 ? 'меньше 1' : big(Math.floor(v)))
export const star = (v: number) => comma(v, 1)
interface Metric { n: string; f: (v: number, l: { rate: number; cur: string }) => string; x: string; now: (l: LandView) => number; slice?: true; max?: number }
/** Names, units and plain explanations of all numbers. */
export const METRIC: Record<Key, Metric> = {
  all: { n: 'Абоненты', f: people, now: l => l.now.all, slice: true, x: 'Все, кто сейчас платит вам за связь. Пакет «дом и мобильный» считается одним абонентом.' },
  mob: { n: 'Мобильные абоненты', f: people, now: l => l.now.mob, x: 'Номера телефонов в вашей сети, вместе с теми, кто взял общий пакет.' },
  home: { n: 'Дома с вашим интернетом', f: people, now: l => l.now.home, x: 'Квартиры и дома, где интернет проводите вы, вместе с общими пакетами.' },
  both: { n: 'Общие пакеты', f: people, now: l => l.now.both, x: 'Люди, которые взяли у вас и телефон, и домашний интернет. Они уходят реже остальных.' },
  online: { n: 'Онлайн сейчас', f: people, now: l => l.now.online, x: 'Сколько ваших абонентов прямо сейчас в сети. Ночью их меньше, вечером больше. При аварии число падает.' },
  gain: { n: 'Приход и уход', f: people, now: l => l.hour.add, x: 'Сколько людей подключилось и сколько ушло. Люди выбирают по цене, покрытию дома и на работе, скорости, надёжности, поддержке и отзывам.' },
  lost: { n: 'Ушли', f: people, now: l => l.hour.lost, x: 'Сколько абонентов сменили оператора. Договор и привычка удерживают, рост цены и аварии подталкивают.' },
  inc: { n: 'Доход и расход', f: (v, l) => cash(v, l), now: l => l.now.incM, x: 'Доход это плата абонентов. Расход это аренда крыш, электричество, каналы, люди, магазины и реклама.' },
  out: { n: 'Расход', f: (v, l) => cash(v, l), now: l => l.now.outM, x: 'Всё, что компания тратит на работу сети. Бюджет бесконечный: минус ничего не запрещает.' },
  shareM: { n: 'Доля рынка, мобильная связь', f: share, now: l => l.now.shareM, x: 'Какая часть всех мобильных номеров страны у вас. Остальное делят настоящие операторы.' },
  shareH: { n: 'Доля рынка, дом', f: share, now: l => l.now.shareH, x: 'Какая часть всех домашних подключений страны у вас.' },
  traffic: { n: 'Трафик', f: gbit, now: l => l.now.traffic, x: 'Сколько данных проходит через вашу сеть каждую секунду. Больше всего вечером, меньше всего под утро.' },
  speed: { n: 'Скорость мобильного интернета', f: mbit, now: l => l.now.speed, x: 'Средняя скорость у ваших абонентов с учётом загрузки вышек. Для видео в хорошем качестве хватает 10 Мбит/с.' },
  ping: { n: 'Задержка', f: v => `${int(v)}\u00a0мс`, now: l => l.now.ping, x: 'Время, за которое сигнал доходит до сервера и обратно. Меньше 50 мс хорошо для игр. Точка обмена и видео-кэш сокращают путь.' },
  drops: { n: 'Обрывы звонков', f: v => `${comma(v, 1)}%`, now: l => l.now.drops, x: 'Сколько разговоров прерывается. Причины: перегруженная вышка, авария или место без сигнала.' },
  cov: { n: 'Покрытие населения', f: share, now: l => l.now.cov, x: 'Какая часть жителей страны ловит ваш быстрый интернет у себя дома, внутри здания.' },
  area: { n: 'Покрытие территории', f: share, now: l => l.now.area, x: 'Какая часть площади страны под вашим сигналом. Людей в городах много на малой площади, поэтому это число растёт медленнее.' },
  load: { n: 'Загрузка вышек', f: v => pct(v), now: l => l.now.load, x: 'Насколько заняты вышки прямо сейчас. Больше 80%: вечером интернет заметно медленнее. Помогают новые частоты и соседние вышки.' },
  up: { n: 'Работает без сбоев', f: v => `${comma(v * 100, v > 0.9995 ? 2 : 1)}%`, now: l => l.now.upNow, max: 1, x: 'Доля абонентов, у которых всё работает. Среднее за всё время показывает, насколько сеть надёжна.' },
  compl: { n: 'Жалобы в день', f: people, now: l => l.compl, x: 'Сколько людей жалуется за сутки. Люди пишут о слабом сигнале, медленном вечере, авариях, цене и долгом ответе поддержки.' },
  stars: { n: 'Оценка клиентов', f: star, now: l => l.stars, max: 5, x: 'Средняя оценка от 1 до 5. Она меняется за несколько дней: цена, качество, очередь в поддержку и аварии.' },
  quality: { n: 'Качество сети', f: v => `${int(v)} из 100`, now: l => l.now.quality, max: 100, x: 'Общая оценка сети: покрытие, скорость, надёжность и запас мощности.' },
}
/** A number that opens its chart and an explanation. */
export function Tile({ k, l, name, v, tone = '', note }: { k: Key; l: LandView; name?: string; v?: string; tone?: string; note?: ComponentChildren }) { const m = METRIC[k]; return <button type="button" class={`tile ${tone}`} onClick={() => { feel('tap'); go('metric', { key: k }) }}><small>{name ?? m.n}</small><b>{v ?? m.f(m.now(l), l)}</b>{note && <em>{note}</em>}<ChevronRight size={15} /></button> }
export const plus = (v: number) => (v >= 0 ? '+' : '−') + (Math.abs(v) < 10 ? comma(Math.abs(v), 1) : big(Math.abs(v)))
/** A horizontal comparison of names with a share. */
export function Bars({ list, f, max }: { list: { nm: string; v: number; col?: string; sub?: string; on?: () => void }[]; f: (v: number) => string; max?: number }) { const m = max ?? Math.max(1e-9, ...list.map(x => x.v)); return <div class="bars">{list.map(x => { const in_ = <><span><b>{x.nm}</b>{x.sub && <small>{x.sub}</small>}</span><em>{f(x.v)}</em><i><u style={{ transform: `scaleX(${Math.max(0.003, Math.min(1, x.v / m))})`, background: x.col || undefined }} /></i></>; return x.on ? <button type="button" key={x.nm} onClick={() => { feel('tap'); x.on!() }}>{in_}</button> : <div key={x.nm}>{in_}</div> })}</div> }
export function Range({ name, v, min, max, step = 1, f, on, done }: { name: string; v: number; min: number; max: number; step?: number; f: (v: number) => string; on: (v: number) => void; done?: (v: number) => void }) { return <label class="range"><span class="range-h">{name}<b>{f(v)}</b></span><input type="range" aria-label={name} min={min} max={max} step={step} value={v} onInput={e => on(+e.currentTarget.value)} onChange={e => done?.(+e.currentTarget.value)} /></label> }
/** A choice by plus and minus for whole numbers. */
export function Step({ name, hint, v, min = 0, max = 1e6, step = 1, f = String, set }: { name: string; hint?: string; v: number; min?: number; max?: number; step?: number; f?: (v: number) => string; set: (v: number) => void }) { const to = (x: number) => { feel('tap'); set(Math.min(max, Math.max(min, +x.toFixed(4)))) }; return <div class="row still step"><span class="grow"><b>{name}</b>{hint && <small>{hint}</small>}</span><button type="button" aria-label={`${name}: меньше`} disabled={v <= min} onClick={() => to(v - step)}>−</button><output>{f(v)}</output><button type="button" aria-label={`${name}: больше`} disabled={v >= max} onClick={() => to(v + step)}>+</button></div> }
export { comma }
