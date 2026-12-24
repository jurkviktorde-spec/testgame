import { ChevronRight, Star } from 'lucide-preact'
import type { ComponentChildren } from 'preact'
import { feel } from '../../app/client'
import { PAINT } from '../../fon/data'
import type { Key } from '../../fon/engine'
import type { Part, Spec } from '../../fon/types'
import { big, int, pct } from '../../sim/format'
import { comma, gbit } from '../isp/kit'
import { go, type Info } from './state'

export const usd = (v: number) => `${v < 0 ? '−' : ''}${Math.abs(v) >= 1e4 ? big(Math.abs(v)) : int(Math.abs(v))}\u00a0$`
export const fine = (v: number) => (v > 0 && v < 1 ? 'меньше 1' : big(Math.floor(v)))
export const part = (v: number) => (v <= 0 ? '0%' : v < 0.0001 ? '<0,01%' : v < 0.01 ? `${comma(v * 100, 2).replace(/,?0+$/, '')}%` : v < 0.1 || (v > 0.99 && v < 1) ? `${comma(v * 100, 1).replace(/,0$/, '')}%` : pct(v))
export const PART: Record<Part, string> = { price: 'Цена', bat: 'Батарея', cam: 'Камера', fast: 'Скорость', upd: 'Обновления', rel: 'Надёжность', soft: 'Система' }
interface Metric { n: string; f: (v: number) => string; x: string; now: (i: Info) => number; max?: number; low?: true /* the axis does not start at 0 */ }
export const METRIC: Record<Key, Metric> = {
  fleet: { n: 'Телефоны у людей', f: fine, now: i => i.now.fleet, low: true, x: 'Все ваши телефоны, которыми сейчас пользуются. Новые покупают, старые ломаются, теряются и меняются на другие.' },
  on: { n: 'Включены сейчас', f: fine, now: i => i.now.on, low: true, x: 'Телефоны, которые включены в эту минуту. Ночью часть людей выключает их, поэтому число плавно ходит вслед за днём и ночью по всему миру.' },
  use: { n: 'Пользуются сейчас', f: fine, now: i => i.now.use, x: 'Экран горит, человек что-то делает. Если в стране пропал интернет, пользуются меньше.' },
  day: { n: 'Продажи в день', f: fine, now: i => i.now.day, x: 'Сколько телефонов продаётся за сутки при нынешнем спросе. Зависит от цены, отзывов, рекламы, новинок и того, есть ли товар.' },
  share: { n: 'Доля продаж', f: part, now: i => i.now.share, x: 'Сколько из всех телефонов, которые сейчас покупают в ваших странах, сделали вы.' },
  base: { n: 'Доля среди всех телефонов', f: part, now: i => i.now.base, x: 'Сколько людей с телефоном держат именно ваш. Меняется медленно: телефон меняют раз в четыре года.' },
  fresh: { n: 'С последним обновлением', f: part, now: i => i.now.fresh, x: 'Доля телефонов, у которых уже стоит самая новая прошивка для их модели.' },
  safe: { n: 'Защищены', f: part, now: i => i.now.safe, x: 'Доля телефонов, на которых закрыта последняя найденная дыра. Остальным нужна заплатка.' },
  crash: { n: 'Сбои', f: v => `${comma(v, 1)} на 1000`, now: i => i.now.crash, x: 'Сколько зависаний и перезагрузок в день приходится на 1000 телефонов. Резкий рост после обновления говорит об ошибке.' },
  bat: { n: 'Хватает заряда', f: v => `${int(v)}\u00a0ч`, now: i => i.now.bat, low: true, x: 'Сколько часов обычной работы держит батарея в среднем. Зависит от моделей, настроек и ошибок в прошивке.' },
  stars: { n: 'Оценка людей', f: v => comma(v, 2), now: i => i.now.stars, max: 5, low: true, x: 'Средняя оценка от 1 до 5. Складывается из цены, батареи, камеры, скорости, обновлений, надёжности и системы.' },
  compl: { n: 'Жалобы в день', f: fine, now: i => i.now.compl, x: 'Сколько людей за сутки пишет или звонит с жалобой.' },
  stock: { n: 'Телефоны на складах', f: fine, now: i => i.now.stock, x: 'Готовые телефоны, которые ещё не купили. Мало: людям придётся ждать. Много: деньги лежат на полках.' },
  traffic: { n: 'Трафик обновлений', f: gbit, now: i => i.now.traffic, x: 'Сколько данных каждую секунду уходит с ваших серверов на телефоны, которые обновляются.' },
  queue: { n: 'Очередь в ремонт', f: v => (v < 0.05 ? 'нет' : `${comma(v, 1)} дн.`), now: i => i.now.queue, x: 'Сколько ждать ремонта. Больше сервисных центров: короче очередь.' },
  sold: { n: 'Продано', f: fine, now: i => i.sold, x: 'Сколько телефонов купили за выбранное время и сколько старых ушло.' }, gone: { n: 'Ушли из жизни', f: fine, now: i => i.gone, x: 'Сломались, потерялись или их сменили на другие.' }, back: { n: 'Возвраты', f: fine, now: () => 0, x: 'Телефоны, которые вернули или обменяли.' },
  inc: { n: 'Доход и расход', f: usd, now: i => i.now.incD, x: 'Доход: телефоны и услуги. Расход: детали, завод, реклама, ремонт, поддержка и серверы. Бюджет бесконечный, убыток ничего не запрещает.' }, out: { n: 'Расход', f: usd, now: i => i.now.outD, x: 'Всё, что компания тратит.' },
}
export function Tile({ k, i, name, v, tone = '', note, to }: { k: Key; i: Info; name?: string; v?: string; tone?: string; note?: ComponentChildren; to?: () => void }) { const m = METRIC[k]; return <button type="button" class={`tile ${tone}`} onClick={() => { feel('tap'); if (to) to(); else go('metric', { key: k }) }}><small>{name ?? m.n}</small><b>{v ?? m.f(m.now(i))}</b>{note && <em>{note}</em>}<ChevronRight size={15} /></button> }
export function Stars({ v, size = 16 }: { v: number; size?: number }) { return <span class="stars5" aria-label={`Оценка ${comma(v, 1)} из 5`}>{[1, 2, 3, 4, 5].map(i => <i key={i} style={{ width: `${size}px`, height: `${size}px` }}><Star size={size} /><u style={{ width: `${Math.max(0, Math.min(1, v - i + 1)) * 100}%` }}><Star size={size} fill="currentColor" /></u></i>)}</span> }
/** A big circle with the share of updated phones. */
export function Ring({ v, size = 148, children, off = 0 }: { v: number; size?: number; children: ComponentChildren; off?: number /* offered, but not yet installed */ }) { const r = size / 2 - 9, L = 2 * Math.PI * r; return <div class="ring" style={{ width: `${size}px`, height: `${size}px` }}><svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}><circle cx={size / 2} cy={size / 2} r={r} class="ring-0" /><circle cx={size / 2} cy={size / 2} r={r} class="ring-1" stroke-dasharray={`${L * Math.min(1, v + off)} ${L}`} /><circle cx={size / 2} cy={size / 2} r={r} class="ring-2" stroke-dasharray={`${L * Math.min(1, v)} ${L}`} /></svg><div>{children}</div></div> }
/** The phone as it looks: the back with its cameras and the screen. */
export function Phone({ sp, col, h = 190, os = '', acc = '#57d3c3' }: { sp: Spec; col: number; h?: number; os?: string; acc?: string }) {
  const c = PAINT[col]?.[1] ?? '#3a4046', k = sp.scr / 6.7, H = sp.fold ? 176 : 164 * Math.min(1.06, k), w = sp.fold ? 150 : H * 0.475, id = `g${col}${sp.cam}${sp.fold ? 1 : 0}${acc.slice(1)}`, rim = ['#0000', '#c9d1d455', '#e6d9c288'][sp.mat], n = Math.min(4, Math.max(1, sp.cam - (sp.cam > 2 ? 1 : 0))), y0 = (180 - H) / 2
  return <svg class="phone-art" height={h} viewBox={`0 0 ${sp.fold ? 250 : 176} 180`} role="img" aria-label="Телефон"><defs><linearGradient id={id + 'b'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color={c} /><stop offset=".5" stop-color={c} stop-opacity=".86" /><stop offset="1" stop-color={c} /></linearGradient><linearGradient id={id + 's'} x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color={acc} /><stop offset=".55" stop-color="#1b4c6b" /><stop offset="1" stop-color="#0c1722" /></linearGradient></defs>
    <g transform={`translate(4 ${y0})`}><rect width={H * 0.475} height={H} rx="13" fill="#0b1116" /><rect x=".8" y=".8" width={H * 0.475 - 1.6} height={H - 1.6} rx="12.2" fill={`url(#${id}b)`} stroke={rim} stroke-width="1.6" /><rect x="7" y="7" width={n > 2 ? 34 : 19} height={n === 1 ? 19 : 34} rx="8" fill="#0006" />{Array.from({ length: n }, (_, i) => { const x = 16.5 + (i > 1 ? 15 : 0), y = 16.5 + (i % 2) * 15 + (n === 3 && i === 2 ? 7.5 : 0); return <g key={i}><circle cx={x} cy={y} r={5.4 + sp.cam * 0.25} fill="#0a0f13" stroke="#ffffff30" /><circle cx={x - 1.4} cy={y - 1.6} r="1.5" fill="#7fb4ff88" /></g> })}</g>
    <g transform={`translate(${sp.fold ? 94 : 92} ${y0})`}><rect width={w} height={H} rx="13" fill="#0b1116" stroke={['#4a555c', '#b7c0c4', '#cbbfa8'][sp.mat]} stroke-width="1.4" /><rect x="3" y="3" width={w - 6} height={H - 6} rx="10.4" fill={`url(#${id}s)`} />{sp.fold && <path d={`M${w / 2} 3V${H - 3}`} stroke="#0004" stroke-width="2" />}<circle cx={sp.fold ? w * 0.75 : w / 2} cy="10" r="2.3" fill="#05080b" /><text x={w / 2} y="42" text-anchor="middle" class="pa-t">12:45</text><text x={w / 2} y="53" text-anchor="middle" class="pa-s">{os.slice(0, 18)}</text>{[0, 1, 2, 3].map(i => <rect key={i} x={w / 2 - 31 + i * 16.4} y={H - 25} width="13" height="13" rx="4" fill={['#ffffffd9', '#ffb347', '#8fd0b8', '#ffffff66'][i]} />)}</g></svg>
}
export { comma }
