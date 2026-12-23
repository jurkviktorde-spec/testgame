import { Bell, FastForward, Globe, Hammer, Hourglass, Layers, Menu, Pause, Play, Power, Route, Search, Square, TrendingUp, Undo2, Wrench, Zap, BarChart3, X, ShieldCheck, TriangleAlert } from 'lucide-preact'
import { feel, live, nav, sfx, sim, toast, ui } from '../app/client'
import { use } from '../app/store'
import { big, duration, int, pct, plural } from '../sim/format'
import { roughly } from '../sim/notify'
import { forecast, lossAt } from '../sim/repair'
import type { Incident } from '../sim/types'
import { Btn, gameNow, IconBtn, loadTone, nameOf, Num, Seg, useTick, type IconT } from './kit'
import { clock, clockSec, dayText } from './words'

export const tbps = (v: number) => (v < 1 ? `${int(v * 1000)}\u00a0Гбит/с` : `${v < 10 ? v.toFixed(1).replace('.', ',') : int(v)}\u00a0Тбит/с`)
export const SPEEDS: [number, string][] = [[0, 'Пауза'], [1, '1×'], [10, '10×'], [60, '60×'], [600, '600×']]
export const stillOut = (i: Incident, t = gameNow()) => i.impact.people * lossAt(i, t)
export const worst = (l: Incident[]) => l.slice().sort((a, b) => +!!a.start - +!!b.start || b.impact.people - a.impact.people)

export function Top() {
  const s = use(live, v => v.s), slow = use(live, v => v.slow), open = use(ui, u => u.speedOpen); useTick(1000); if (!s || !slow) return null
  const n = slow.incidents.length, waiting = slow.incidents.filter(i => !i.start).length, now = gameNow(), off = s.demand ? s.offline / s.demand : 0
  const [tone, text] = !n ? (Object.keys(slow.offs).length ? ['manual', `Выключено: ${Object.keys(slow.offs).length}`] : ['ok', 'Сеть работает']) : waiting ? ['bad', `${n} ${plural(n, 'авария', 'аварии', 'аварий')}`] : ['warn', `${n} в ремонте`]
  return <div class="top">
    <button type="button" class="online" aria-label="Статистика" onClick={() => { feel('tap'); nav.open({ k: 'stats' }) }}><Num v={s.online} f={big} class="numeral" /><small>{off > 0.0005 ? <>онлайн, <em>без связи {big(s.offline)}</em></> : 'людей онлайн'}</small></button>
    <div class="top-r">
      <button type="button" class={`state ${tone}`} onClick={() => { feel('tap'); nav.open({ k: n ? 'incidents' : Object.keys(slow.offs).length ? 'offlist' : 'services' }) }}>{n ? <TriangleAlert size={18} /> : tone === 'manual' ? <Power size={18} /> : <ShieldCheck size={18} />}{text}</button>
      <button type="button" class="clock" aria-expanded={open} aria-label="Скорость времени" onClick={() => { feel('tap'); ui.set({ speedOpen: !open }) }}>{s.skip ? <FastForward size={16} /> : s.speed ? <Play size={15} /> : <Pause size={16} />}<span>{dayText(now)}, {s.skip || s.speed > 10 ? clock(now) : clockSec(now)}</span><b>{s.skip ? 'перемотка' : SPEEDS.find(x => x[0] === s.speed)?.[1] ?? `${s.speed}×`}</b></button>
    </div>
    <button type="button" class="flow" onClick={() => { feel('tap'); nav.open({ k: 'busiest' }) }}><span>Трафик <Num v={s.traffic} f={tbps} /></span><span>Нагрузка <Num v={s.load} f={v => pct(v)} class={loadTone(s.load)} /></span><TrendingUp size={16} /></button>
    {open && <div class="speeds"><Seg label="Скорость времени" items={SPEEDS} v={s.skip ? -1 : s.speed} on={v => { void sim.speed(v); sfx('tap') }} /></div>}
  </div>
}

export function chipState(i: Incident, now: number) { const f = forecast(i, now), out = i.impact.people * lossAt(i, now); return { out, f, text: !i.start ? 'Ждёт ремонта' : f ? `${f.why ?? f.name}, осталось около ${duration(roughly(f.left))}` : '' } }
export function Chips() {
  const slow = use(live, v => v.slow); useTick(1000); if (!slow?.incidents.length) return null
  const now = gameNow(), l = worst(slow.incidents)
  return <div class="chips">{l.slice(0, 8).map(i => { const c = chipState(i, now); return <button type="button" key={i.id} class={`chip ${i.start ? 'warn' : 'bad'}`} onClick={() => { feel('tap'); nav.open({ k: 'inc', id: i.id }) }}><b>{i.title}</b><small>{c.text}</small><span>{c.out > i.impact.people * 0.02 ? <>без связи <b>{big(c.out)}</b></> : 'люди снова онлайн'}</span>{c.f && <u><i style={{ transform: `scaleX(${c.f.progress})` }} /></u>}</button> })}{l.length > 8 && <button type="button" class="chip more" onClick={() => nav.open({ k: 'incidents' })}><b>Ещё {l.length - 8}</b></button>}</div>
}

export interface Action { name: string; hint?: string; icon: IconT; tone: 'main' | 'bad' | 'plain' | 'manual'; run: () => void }
/** The one thing that makes sense to do next. */
export function mainAction(): Action {
  const { s, slow } = live.v, now = gameNow(), inc = slow?.incidents ?? []
  if (s?.skip) return { name: 'Остановить перемотку', hint: s.skip.end ? `Осталось ${duration(Math.max(0, s.skip.end - s.time))} игрового времени` : undefined, icon: Square, tone: 'plain', run: () => void sim.stopSkip() }
  const wait = inc.filter(i => !i.start), out = inc.filter(i => !i.by && i.impact.people * lossAt(i, now) > 0), fix = (id: string) => { sfx('fix'); feel('heavy'); void sim.fix(id) }
  if (wait.length > 1) return { name: `Починить всё (${wait.length})`, hint: 'Ремонт и обход для каждой поломки', icon: Wrench, tone: 'main', run: () => { sfx('fix'); feel('heavy'); void sim.fixAll() } }
  if (wait.length) return { name: 'Починить', hint: wait[0].title, icon: Wrench, tone: 'main', run: () => fix(wait[0].id) }
  if (out.length) { const i = worst(out)[0]; return { name: out.length > 1 ? `Обойти поломки (${out.length})` : 'Обойти поломку', hint: 'Люди вернутся в сеть за минуты, ремонт продолжится', icon: Route, tone: 'main', run: () => { sfx('stage'); if (out.length > 1) void sim.fixAll(); else void sim.bypass(i.target) } } }
  if (inc.length) { const by = inc.find(i => i.by && now < i.by + i.byMs); if (by) return { name: 'Перемотать до обхода', hint: `Люди вернутся через ${duration(by.by + by.byMs - now)}`, icon: FastForward, tone: 'main', run: () => void sim.skip('by', by.id) }; const i = inc.map(i => ({ i, left: forecast(i, now)?.left ?? Infinity })).sort((a, b) => a.left - b.left)[0]; return { name: 'Перемотать до конца ремонта', hint: `${nameOf(i.i.target)}: ещё около ${duration(roughly(i.left))}`, icon: FastForward, tone: 'main', run: () => void sim.skip('inc', i.i.id) } }
  const offs = Object.entries(slow?.offs ?? {}), boot = offs.filter(o => o[1].up)
  if (boot.length) { const last = boot.sort((a, b) => b[1].up!.b - a[1].up!.b)[0]; return { name: 'Перемотать до включения', hint: `Ещё ${duration(last[1].up!.b - now)}`, icon: FastForward, tone: 'main', run: () => void sim.skip('boot', last[0]) } }
  if (offs.length) return { name: 'Включить всё обратно', hint: `Выключено вами: ${offs.length}`, icon: Power, tone: 'manual', run: () => { sfx('on'); void sim.allOn() } }
  if (slow?.freq === 'off' || slow?.sandbox === false) return slow.sandbox ? { name: 'Устроить аварию', hint: 'Случайные сбои сейчас выключены', icon: Zap, tone: 'main', run: () => nav.open({ k: 'chaos' }) } : { name: 'Следим за сетью', hint: 'Скоро что-то случится', icon: Hourglass, tone: 'plain', run: () => void sim.speed(s?.speed === 600 ? 60 : 600) }
  return { name: 'Дождаться следующего сбоя', hint: 'Всё работает. Время пойдёт быстрее', icon: FastForward, tone: 'main', run: () => void sim.skip('next') }
}
export function Main() { use(live, v => v.s); const a = mainAction(); return <Btn id="main" icon={a.icon} tone={a.tone} hint={a.hint} class="big" onClick={a.run} sound={false}>{a.name}</Btn> }

export function Dock() {
  const bad = use(live, v => v.s?.apps.reduce((a, x) => a + (x ? 1 : 0), 0) ?? 0), slow = use(live, v => v.slow), placing = use(ui, u => u.placing), picking = use(ui, u => u.picking); if (placing || picking) return null
  return <div class="dock"><Chips /><Main /><nav><Tab icon={Globe} name="Сайты" k="sites" n={bad} /><Tab icon={Hammer} name="Построить" k="build" /><Tab icon={Layers} name="Слои" k="layers" /><Tab icon={BarChart3} name="Итоги" k="stats" /><Tab icon={Menu} name="Меню" k="menu" /></nav>{slow?.sandbox === false && <ScenarioBar />}</div>
}
function Tab({ icon: I, name, k, n = 0 }: { icon: IconT; name: string; k: 'sites' | 'build' | 'layers' | 'stats' | 'menu'; n?: number }) { return <button type="button" onClick={() => { feel('tap'); sfx('tap'); nav.open({ k }) }}><I size={24} strokeWidth={1.9} /><span>{name}</span>{n > 0 && <em aria-label={`С проблемами: ${n}`}>{n}</em>}</button> }
import { SCENARIOS } from '../sim/scenarios'
import { leaveScenario } from '../app/client'
function ScenarioBar() {
  const r = use(live, v => v.s?.scenario ?? null); if (!r) return null; const d = SCENARIOS.find(x => x.id === r.id)!
  return <div class="scen"><div class="grow"><b>{d.goal}</b><u><i style={{ transform: `scaleX(${r.goal})` }} /></u><small>Осталось {duration(Math.max(0, r.left))} игрового времени</small></div><IconBtn icon={X} label="Выйти из сценария" onClick={() => void leaveScenario()} /></div>
}
export function SideTools() { const n = use(live, v => (v.slow?.canUndo ? 1 : 0)); return <div class="side"><IconBtn icon={Search} label="Поиск" onClick={() => nav.open({ k: 'search' })} class="glass" />{n ? <IconBtn icon={Undo2} label="Отменить последнее переключение" onClick={() => { void sim.undo(); toast('Последнее переключение отменено', 'ok') }} class="glass" /> : null}</div> }

/** New outage while the game is open: a card on top instead of a system notification. */
export function Alert() {
  const a = use(ui, u => u.alert), slow = use(live, v => v.slow), inc = a && slow?.incidents.find(i => i.id === a.id); if (!a) return null
  const close = () => ui.set({ alert: null })
  return <div class="alert" role="alert"><div class="alert-t" onClick={() => { close(); nav.root({ k: 'inc', id: a.id }) }}><Bell size={20} /><span class="grow"><b>{a.title}</b><small>{a.n > 1 ? `И ещё ${a.n - 1}. ` : ''}{a.text}</small></span></div><div class="alert-b">{inc && !inc.start && <Btn icon={Wrench} tone="main" onClick={() => { close(); sfx('fix'); feel('heavy'); void sim.fix(a.id) }}>Починить</Btn>}<Btn tone="quiet" onClick={() => { close(); nav.root({ k: 'inc', id: a.id }) }}>Подробнее</Btn><IconBtn icon={X} label="Скрыть" onClick={close} /></div></div>
}
export function Toasts() { const l = use(ui, u => u.toasts), alert = use(ui, u => !!u.alert); return <div class={`toasts ${alert ? 'under' : ''}`} aria-live="polite">{l.map(t => <div key={t.id} class={`toast ${t.tone}`}><span>{t.text}</span>{t.act && <button type="button" onClick={() => { t.act!.run(); ui.set({ toasts: ui.v.toasts.filter(x => x.id !== t.id) }) }}>{t.act.name}</button>}</div>)}</div> }
