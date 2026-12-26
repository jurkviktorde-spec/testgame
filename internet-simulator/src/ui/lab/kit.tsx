import { Ambulance, Banknote, Bird, Bug, CarTaxiFront, Cat, ChevronRight, Coffee, Coins, CreditCard, Crown, EyeOff, Flame, Fuel, Ghost, Hospital, Landmark, Laptop, Lightbulb, Lock, LockKeyhole, Megaphone, Monitor, Pickaxe, Plane, PowerOff, Router, Server, ShoppingCart, Skull, Smartphone, Snowflake, Swords, Trash2, TrainFront, Wallet, Waves, Wrench, Zap, KeyRound, Briefcase } from 'lucide-preact'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { feel, sfx, sim } from '../../app/client'
import { SEC } from '../../lab/data'
import type { Act, Sec } from '../../lab/types'
import { big, pct, plural } from '../../sim/format'
import { useAsk, type IconT } from '../kit'
import { clock, dayText } from '../words'
import { openCause, run } from './state'

export const SIGNS: IconT[] = [Cat, Coffee, Coins, Lock, Bird, Wallet, Ghost, Bug, Skull, Flame, Zap, Snowflake, Crown]
export const COLOURS = ['#D55181', '#ff7a45', '#ffb347', '#8fce5a', '#57d3c3', '#4F86E8', '#a18cff', '#e8f1f2']
export const ACT_ICON: Record<Act, IconT> = { prank: Cat, ads: Megaphone, spy: EyeOff, steal: KeyRound, bank: Banknote, mine: Pickaxe, army: Swords, jam: Waves, lock: LockKeyhole, wipe: Trash2, off: PowerOff }
export const DEV_ICON: IconT[] = [Smartphone, Laptop, Server, Router, Monitor]
export const SEC_ICON: Record<Sec, IconT> = { pay: CreditCard, bank: Landmark, shop: ShoppingCart, taxi: CarTaxiFront, air: Plane, rail: TrainFront, hosp: Hospital, sos: Ambulance, fuel: Fuel, power: Lightbulb, office: Briefcase, gov: Landmark }
export const Logo = ({ sign, col, size = 40 }: { sign: number; col: string; size?: number }) => { const I = SIGNS[sign] ?? Bug; return <span class="logo" style={{ background: col, width: `${size}px`, height: `${size}px` }}><I size={size * 0.58} strokeWidth={2.2} /></span> }
export const comma = (v: number, d: number) => v.toFixed(d).replace('.', ',')
export const usd = (v: number) => `${big(Math.abs(v) < 1000 ? Math.round(v) : v)}\u00a0$`
export const fine = (v: number) => (v > 0 && v < 1 ? 'меньше 1' : big(Math.floor(v)))
export const part = (v: number) => (v <= 0 ? '0%' : v < 0.0001 ? '<0,01%' : v < 0.01 ? `${comma(v * 100, 2).replace(/,?0+$/, '')}%` : v < 0.1 || (v > 0.99 && v < 1) ? `${comma(v * 100, 1).replace(/,0$/, '')}%` : pct(v))
export const units = (s: Sec, v: number) => `${big(v)} ${plural(v >= 1e5 ? 5 : Math.floor(v), ...SEC[s].unit)}`
export const tone = (h: number) => (h < 0.8 ? 'bad' : h < 0.97 ? 'warn' : '')
/** A number that opens its chart. */
export function Tile({ n, v, note, tone = '', on }: { n: string; v: ComponentChildren; note?: ComponentChildren; tone?: string; on?: () => void }) { const in_ = <><small>{n}</small><b>{v}</b>{note && <em>{note}</em>}{on && <ChevronRight size={15} />}</>; return on ? <button type="button" class={`tile ${tone}`} onClick={() => { feel('tap'); on() }}>{in_}</button> : <div class={`tile ${tone}`}>{in_}</div> }
/** A horizontal comparison of names with a share. */
export function Bars({ list, f, max }: { list: { nm: string; v: number; col?: string; sub?: ComponentChildren; on?: () => void; more?: number /* a second, paler part */ }[]; f: (v: number) => string; max?: number }) { const m = max ?? Math.max(1e-9, ...list.map(x => x.v)), k = (v: number) => `scaleX(${Math.max(0.003, Math.min(1, v / m))})`; return <div class="bars">{list.map(x => { const in_ = <><span><b>{x.nm}</b>{x.sub && <small>{x.sub}</small>}</span><em>{f(x.v)}</em><i><u class="pale" style={{ transform: k(x.v), background: x.col || undefined }} /><u style={{ transform: k(x.more ?? x.v), background: x.col || undefined }} /></i></>; return x.on ? <button type="button" key={x.nm} onClick={() => { feel('tap'); x.on!() }}>{in_}</button> : <div key={x.nm}>{in_}</div> })}</div> }
export function Range({ name, v, min, max, step = 1, f, on }: { name: string; v: number; min: number; max: number; step?: number; f: (v: number) => string; on: (v: number) => void }) { return <label class="range"><span class="range-h">{name}<b>{f(v)}</b></span><input type="range" aria-label={name} min={min} max={max} step={step} value={v} onInput={e => on(+e.currentTarget.value)} /></label> }
/** Cards of which one or several can be chosen. */
export function Pick({ items, one, two }: { items: { k: string; n: string; x?: string; I?: IconT; on: boolean; no?: boolean; set: () => void }[]; one?: boolean; two?: boolean }) { return <div class={`pick2 ${two ? 'two' : ''}`} role={one ? 'radiogroup' : 'group'}>{items.map(({ k, n, x, I, on, no, set }) => <button type="button" key={k} role={one ? 'radio' : 'checkbox'} aria-checked={on} disabled={no} class={on ? 'on' : ''} onClick={() => { feel('tap'); sfx('tap'); set() }}>{I && <I size={22} />}<span><b>{n}</b>{x && <small>{x}</small>}</span></button>)}</div> }

// ---------------------------------------------------------------- parts of a whole over time
export const C5 = ['#2FA597', '#4F86E8', '#C98500', '#D55181', '#6b8089']
export interface Area { name: string; color: string; p: { t: number; v: number }[] }
/** Stacked areas: how much of the whole each part takes. A touch shows all numbers of that moment. */
export function Stack({ areas, from, to, f, h = 190, label, marks = [], sum = true }: { areas: Area[]; from: number; to: number; f: (v: number) => string; h?: number; label: string; marks?: { t: number; n: string }[]; sum?: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null), tip = useRef<HTMLDivElement>(null), touch = useRef<number | null>(null), P = useRef({ areas, from, to, f, marks }); P.current = { areas, from, to, f, marks }
  const draw = () => {
    const c = cv.current, q = P.current; if (!c?.clientWidth) return; const W = c.clientWidth, H = c.clientHeight, d = Math.min(3, window.devicePixelRatio || 1); if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d) }
    const x = c.getContext('2d')!; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H); const T = 8, B = H - 20, base = q.areas[0]?.p ?? [], n = base.length, tot = base.map((_, i) => q.areas.reduce((a, l) => a + (l.p[i]?.v ?? 0), 0)), hi = Math.max(1e-9, ...tot) * 1.08, X = (t: number) => 2 + ((t - q.from) / Math.max(1, q.to - q.from)) * (W - 4), Y = (v: number) => B - (v / hi) * (B - T); x.font = '500 11px "Golos Text Variable",sans-serif'; x.textBaseline = 'middle'
    for (let i = 0; i <= 2; i++) { const y = Math.round(Y((hi * i) / 2)) + 0.5; x.strokeStyle = 'rgba(157,176,181,.14)'; x.lineWidth = 1; x.beginPath(); x.moveTo(2, y); x.lineTo(W - 2, y); x.stroke() }
    const low = Array(n).fill(0) as number[]; if (n > 1) for (const l of q.areas) { x.beginPath(); for (let i = 0; i < n; i++) x[i ? 'lineTo' : 'moveTo'](X(base[i].t), Y(low[i] + (l.p[i]?.v ?? 0))); for (let i = n - 1; i >= 0; i--) x.lineTo(X(base[i].t), Y(low[i])); x.closePath(); x.fillStyle = l.color; x.fill(); for (let i = 0; i < n; i++) low[i] += l.p[i]?.v ?? 0; x.beginPath(); for (let i = 0; i < n; i++) x[i ? 'lineTo' : 'moveTo'](X(base[i].t), Y(low[i])); x.strokeStyle = '#121A21'; x.lineWidth = 1.5; x.stroke() }
    for (const m of q.marks) { const px = Math.round(X(m.t)) + 0.5; if (px < 0 || px > W) continue; x.setLineDash([3, 3]); x.strokeStyle = '#e8f1f2aa'; x.lineWidth = 1; x.beginPath(); x.moveTo(px, T + 4); x.lineTo(px, B); x.stroke(); x.setLineDash([]); x.fillStyle = '#e8f1f2'; x.beginPath(); x.arc(px, T + 3, 3, 0, 7); x.fill() }
    const span = q.to - q.from, step = [6e4, 3e5, 9e5, 18e5, 36e5, 72e5, 108e5, 216e5, 432e5, 864e5, 1728e5, 4320e5, 6048e5, 2592e6, 7776e6].find(k => span / k <= Math.max(2, W / 90)) ?? 31536e6, off = new Date(q.to).getTimezoneOffset() * 60000; x.fillStyle = '#8DA2A8'; x.textAlign = 'center'; for (let t = Math.ceil((q.from - off) / step) * step + off; t <= q.to; t += step) { const px = X(t); if (px > 20 && px < W - 20) x.fillText(step >= 864e5 ? dayText(t) : clock(t), px, H - 7) }
    x.textAlign = 'left'; for (const i of [1, 2]) { const s = q.f((hi * i) / 2), y = Math.max(T + 6, Y((hi * i) / 2) - 8); x.fillStyle = 'rgba(18,26,33,.9)'; x.fillRect(2, y - 7, x.measureText(s).width + 5, 14); x.fillStyle = '#A9BBC0'; x.fillText(s, 4, y) }
    const tp = tip.current!; if (touch.current === null || n < 2) { tp.style.opacity = '0'; return } const t = q.from + ((touch.current - 2) / (W - 4)) * span; let i = 0; for (let k = 0; k < n; k++) if (Math.abs(base[k].t - t) < Math.abs(base[i].t - t)) i = k; const px = X(base[i].t); x.strokeStyle = '#fff'; x.lineWidth = 1; x.beginPath(); x.moveTo(px, T); x.lineTo(px, B); x.stroke()
    const near = q.marks.find(m => Math.abs(X(m.t) - px) < 8); tp.replaceChildren(); const add = (tag: string, s: string, col?: string, b?: string) => { const e = document.createElement(tag); if (col) { const k = document.createElement('i'); k.style.background = col; e.append(k) } e.append(s); if (b) { const g = document.createElement('b'); g.textContent = b; e.append(g) } tp.append(e) }; add('time', `${dayText(base[i].t)}, ${clock(base[i].t)}`); for (const l of [...q.areas].reverse()) if ((l.p[i]?.v ?? 0) > 0) add('span', l.name + ' ', l.color, q.f(l.p[i].v)); if (sum) add('span', 'Всего ', undefined, q.f(tot[i])); if (near) add('em', near.n); tp.style.opacity = '1'; const w = tp.offsetWidth; tp.style.transform = `translate(${Math.max(0, Math.min(W - w, px < W / 2 ? px + 10 : px - w - 10))}px,0)`
  }
  useEffect(draw, [areas, from, to, marks])
  useEffect(() => { const c = cv.current!, ro = new ResizeObserver(draw); ro.observe(c); let on = false; const at = (e: PointerEvent) => Math.max(2, Math.min(c.clientWidth - 2, e.clientX - c.getBoundingClientRect().left)), down = (e: PointerEvent) => { on = true; touch.current = at(e); draw() }, move = (e: PointerEvent) => { if (on) { touch.current = at(e); draw() } }, up = (e: PointerEvent) => { on = false; if (e.type === 'pointercancel') { touch.current = null; draw() } }, out = (e: Event) => { if (e.target !== c && touch.current !== null) { touch.current = null; draw() } }; c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); document.addEventListener('pointerdown', out); return () => { ro.disconnect(); document.removeEventListener('pointerdown', out) } }, [])
  return <div class="chart"><canvas ref={cv} style={{ height: `${h}px` }} role="img" aria-label={label} /><div class="tip" ref={tip} />{areas.length > 1 && <div class="legend">{[...areas].reverse().map(l => <span key={l.name}><i style={{ background: l.color }} />{l.name}</span>)}</div>}</div>
}
export const SPANS: [number, string][] = [[3600000, 'Час'], [86400000, 'Сутки'], [7 * 86400000, 'Неделя'], [30 * 86400000, 'Месяц'], [0, 'Всё']]

// ---------------------------------------------------------------- what to do about a trouble
type Cost = Awaited<ReturnType<typeof sim.labFirst>>[number]
const FIX: Record<Cost['fix'][number], string> = { fix: 'Починить', by: 'Обойти', on: 'Включить', mend: 'Починить', cure: 'Вылечить', stop: 'Остановить' }
export const CAUSE_ICON: Record<Cost['k'], IconT> = { inc: Wrench, off: PowerOff, brk: Zap, vir: Bug, op: Swords }
/** One cause of the damage with the buttons that end it. */
export function CauseCard({ c, n }: { c: Cost; n?: number }) {
  const I = CAUSE_ICON[c.k]; return <article class="cause"><button type="button" class="cause-h" onClick={() => { feel('tap'); openCause(c.i) }}><span class="cause-i">{n ? <b>{n}</b> : <I size={20} />}</span><span class="grow"><b>{c.nm}</b><small>{c.note}{c.cc.length > 0 && `. ${c.cc.map(x => x.n).join(', ')}`}</small></span><em>{usd(c.usd)}<small>в час</small></em></button>
    {c.secs.length > 0 && <p>{c.secs.slice(0, 3).map(s => { const S = SEC_ICON[s.s]; return <span key={s.s}><S size={15} />{s.n} <b>{usd(s.v)}</b></span> })}</p>}{c.fix.length > 0 && <div class="cause-b">{c.fix.map(f => <button type="button" key={f} onClick={() => { feel('heavy'); void run(sim.labFix(c.i, f), 'fix') }}>{FIX[f]}</button>)}</div>}</article>
}
/** What a breakage or an attack costs everyday life. */
export function CostNote({ id }: { id: string }) { const c = useAsk(() => sim.labCost(id), [id], 2500); return c && c.usd >= 1000 ? <div class="cost"><Coins size={22} /><div><b>{c.now >= 1 ? `${usd(c.now)} в час` : usd(c.usd)}</b><small>{c.now >= 1 ? `Во столько обходится людям. Уже потеряно ${usd(c.usd)}${c.units ? `. ${c.units[0].toUpperCase()}${c.units.slice(1)}` : ''}` : `Во столько это обошлось людям${c.top ? `. Дороже всего: ${c.top.toLowerCase()}` : ''}`}</small>{c.now >= 1 && c.secs.length > 0 && <p>{c.secs.map(s => { const S = SEC_ICON[s.s]; return <span key={s.s}><S size={15} />{s.n} <b>{usd(s.v)}</b></span> })}</p>}</div></div> : null }
