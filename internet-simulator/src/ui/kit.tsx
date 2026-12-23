import { Activity, Anchor, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookOpen, Building2, Cable, ChevronRight, Cloud, Flag, Globe, Globe2, LayoutGrid, Network, Route, Satellite, Server, Star, X, Zap } from 'lucide-preact'
import type { ComponentChildren, JSX } from 'preact'
import { useEffect, useReducer, useRef, useState } from 'preact/hooks'
import { feel, live, nav, sfx, ui, worldData } from '../app/client'
import { use } from '../app/store'
import { APP_IDX, APPS } from '../data/apps'
import { SIZES } from '../sim/mine'
import { PROVIDERS, TYPE_NAME } from '../sim/names'
import { pct } from '../sim/format'

export type IconT = typeof Activity
export const TYPE_ICON: Record<string, IconT> = { cloud: Cloud, dc: Server, ix: Network, cdn: Zap, dns: BookOpen, net: Route, land: Anchor, sat: Satellite, cable: Cable, mine: Star, site: Globe, country: Flag, provider: Building2, service: LayoutGrid, world: Globe2 }
export const kindOf = (id: string) => (id === 'world' ? 'world' : id.startsWith('c:') ? 'country' : id.startsWith('p:') ? 'provider' : id.startsWith('s:') ? 'service' : id.startsWith('a:') ? 'site' : live.v.w.cable(id) ? 'cable' : live.v.w.node(id)?.mine ? 'mine' : live.v.w.node(id)?.t ?? 'dc')
const SERV: Record<string, string> = { video: 'Видео', social: 'Соцсети', search: 'Поиск', games: 'Игры', banks: 'Банки', mail: 'Почта', ai: 'ИИ' }
export const countryName = (cc: string) => worldData.countries.find(c => c.cc === cc)?.name ?? cc
export function nameOf(id: string) { return id === 'world' ? 'Весь мир' : id.startsWith('c:') ? countryName(id.slice(2)) : id.startsWith('p:') ? PROVIDERS[id.slice(2)] ?? id : id.startsWith('s:') ? SERV[id.slice(2)] ?? id : id.startsWith('a:') ? APPS[APP_IDX.get(id.slice(2).split(':')[0]) ?? 0].name : live.v.w.cable(id)?.name ?? live.v.w.node(id)?.name ?? id }
export function subOf(id: string) { const k = kindOf(id), n = live.v.w.node(id), c = live.v.w.cable(id); return n?.mine ? `${SIZES[n.mine.size].name} · ${n.mine.place}` : n ? `${TYPE_NAME[n.t]} · ${n.t === 'sat' ? n.code : `${n.city}, ${countryName(n.cc)}`}` : c ? `Подводный кабель · ${c.km ? Math.round(c.km).toLocaleString('ru-RU') + ' км · ' : ''}${c.year}` : k === 'country' ? 'Страна' : k === 'provider' ? 'Все объекты компании или группы' : k === 'service' ? 'Вид сервисов' : k === 'site' ? `Сайт · ${APPS[APP_IDX.get(id.slice(2)) ?? 0].by}` : 'Все страны и сети' }

/** The time of the world between two messages of the simulation: the clock of the device. */
let seen = 0, seenAt = 0
export function gameNow() { const s = live.v.s; if (!s) return Date.now(); if (s.time !== seen) { seen = s.time; seenAt = performance.now() } return s.time + Math.min(600, performance.now() - seenAt) }
export function useTick(ms = 500) { const [, go] = useReducer<number, void>(n => n + 1, 0); useEffect(() => { const t = setInterval(() => go(), ms); return () => clearInterval(t) }, [ms]) }
/** Asks the simulation for something and repeats the question while the component is visible. */
export function useAsk<T>(f: () => Promise<T>, deps: unknown[], every = 0): T | null {
  const [v, set] = useState<T | null>(null), busy = useRef(false), key = useRef(0)
  useEffect(() => { let on = true; const k = ++key.current, go = () => { if (busy.current && k === key.current && every) return; busy.current = true; f().then(r => { if (on) set(() => r) }).catch(() => {}).finally(() => { busy.current = false }) }; go(); const t = every ? setInterval(go, every) : 0; return () => { on = false; busy.current = false; if (t) clearInterval(t) } }, deps)
  return v
}
/** A number that runs to its new value. */
export function Num({ v, f, ms = 700, class: c }: { v: number; f: (n: number) => string; ms?: number; class?: string }) {
  const el = useRef<HTMLSpanElement>(null), cur = useRef(v), raf = useRef(0), fmt = useRef(f); fmt.current = f
  useEffect(() => { const a = cur.current, t0 = performance.now(); cancelAnimationFrame(raf.current); const go = (t: number) => { const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3; cur.current = a + (v - a) * e; if (el.current) { const s = fmt.current(k >= 1 ? v : cur.current); if (el.current.textContent !== s) el.current.textContent = s } if (k < 1) raf.current = requestAnimationFrame(go) }; raf.current = requestAnimationFrame(go); return () => cancelAnimationFrame(raf.current) }, [v])
  return <span ref={el} class={c}>{f(cur.current)}</span>
}
type BtnP = { icon?: IconT; onClick: () => void; children?: ComponentChildren; hint?: ComponentChildren; tone?: 'main' | 'plain' | 'bad' | 'quiet' | 'manual'; disabled?: boolean; class?: string; id?: string; label?: string; sound?: boolean }
export function Btn({ icon: I, onClick, children, hint, tone = 'plain', disabled, class: c = '', id, label, sound = true }: BtnP) {
  return <button type="button" id={id} aria-label={label} class={`btn ${tone} ${hint ? 'has-hint' : ''} ${c}`} disabled={disabled} onClick={() => { feel('tap'); if (sound) sfx('tap'); onClick() }}>{I && <I size={22} strokeWidth={2} />}{(children || hint) && <span class="btn-t"><b>{children}</b>{hint && <small>{hint}</small>}</span>}</button>
}
export function IconBtn({ icon: I, label, onClick, on, class: c = '' }: { icon: IconT; label: string; onClick: () => void; on?: boolean; class?: string }) { return <button type="button" class={`ib ${on ? 'on' : ''} ${c}`} aria-label={label} title={label} aria-pressed={on} onClick={() => { feel('tap'); onClick() }}><I size={22} fill={on && label.includes('збран') ? 'currentColor' : 'none'} /></button> }
export function Seg<T extends string | number>({ items, v, on, label }: { items: [T, string][]; v: T; on: (v: T) => void; label: string }) { return <div class="seg" role="radiogroup" aria-label={label}>{items.map(([k, n]) => <button type="button" role="radio" aria-checked={k === v} class={k === v ? 'on' : ''} key={k} onClick={() => { feel('tap'); on(k) }}>{n}</button>)}</div> }
export function Toggle({ on, set, children, hint }: { on: boolean; set: (v: boolean) => void; children: ComponentChildren; hint?: string }) { return <button type="button" class="row toggle" role="switch" aria-checked={on} onClick={() => { feel('tap'); sfx('tap'); set(!on) }}><span class="grow"><b>{children}</b>{hint && <small>{hint}</small>}</span><i class={`sw ${on ? 'on' : ''}`} /></button> }
export function Row({ icon: I, title, sub, end, onClick, tone = '', go = true }: { icon?: IconT; title: ComponentChildren; sub?: ComponentChildren; end?: ComponentChildren; onClick?: () => void; tone?: string; go?: boolean }) {
  const in_ = <>{I && <span class={`ri ${tone}`}><I size={20} /></span>}<span class="grow"><b>{title}</b>{sub && <small>{sub}</small>}</span>{end !== undefined && <span class="end">{end}</span>}{onClick && go && <ChevronRight size={18} class="chev" />}</>
  return onClick ? <button type="button" class="row" onClick={() => { feel('tap'); onClick() }}>{in_}</button> : <div class="row still">{in_}</div>
}
export function Fact({ name, v, note, tone = '' }: { name: string; v: ComponentChildren; note?: ComponentChildren; tone?: string }) { return <div class={`fact ${tone}`}><small>{name}</small><b>{v}</b>{note && <em>{note}</em>}</div> }
export function Trend({ v }: { v: number }) { return v > 0 ? <span class="trend rise"><ArrowUp size={16} />растёт</span> : v < 0 ? <span class="trend fall"><ArrowDown size={16} />падает</span> : <span class="trend"><ArrowRight size={16} />стабильно</span> }
export const loadTone = (v: number) => (v >= 0.92 ? 'bad' : v >= 0.8 ? 'warn' : '')
export function Meter({ name, v, text }: { name: string; v: number; text?: string }) { return <div class="meter"><small>{name}</small><i><u class={loadTone(v)} style={{ transform: `scaleX(${Math.max(0.004, Math.min(1, v))})` }} /></i><b>{text ?? pct(v)}</b></div> }
export function Head({ icon: I, title, sub, tools, tone = '' }: { icon?: IconT; title: string; sub?: ComponentChildren; tools?: ComponentChildren; tone?: string }) {
  const deep = use(ui, u => u.stack.length > 1)
  return <header class="head">{deep && <IconBtn icon={ArrowLeft} label="Назад" onClick={nav.back} />}{!deep && I && <span class={`hi ${tone}`}><I size={24} /></span>}<div class="grow"><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{tools}<IconBtn icon={X} label="Закрыть" onClick={nav.close} /></header>
}
export function Section({ title, children, end }: { title: string; children: ComponentChildren; end?: ComponentChildren }) { return <section class="sec"><h3>{title}{end && <span>{end}</span>}</h3>{children}</section> }
/** A label with a colour for a mood or a trust from 0 to 100. */
export const feelTone = (v: number) => (v < 35 ? 'bad' : v < 60 ? 'warn' : 'ok')
export const Empty = ({ icon: I, children }: { icon: IconT; children: ComponentChildren }) => <div class="empty"><I size={34} strokeWidth={1.5} /><p>{children}</p></div>
export const objRow = (id: string, end?: ComponentChildren, sub?: ComponentChildren, open?: () => void): JSX.Element => <Row key={id} icon={TYPE_ICON[kindOf(id)]} title={nameOf(id)} sub={sub ?? subOf(id)} end={end} onClick={open ?? (() => nav.open(id.startsWith('a:') ? { k: 'site', id } : { k: 'object', id }))} />
