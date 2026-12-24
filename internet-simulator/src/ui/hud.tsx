import { Bell, Clock3, Globe, Hammer, Layers, Menu, MessageCircle, Newspaper, Power, RadioTower, Route, Search, ShieldAlert, Star, TrendingUp, Undo2, Wrench, Zap, Smartphone, X, ShieldCheck, TriangleAlert } from 'lucide-preact'
import { feel, live, nav, prefs, sfx, sim, toast, ui } from '../app/client'
import { G } from '../app/globe-ref'
import { use } from '../app/store'
import { big, duration, int, pct, plural } from '../sim/format'
import { ATK, courseOf, STAGES, stageAt } from '../sim/attacks'
import { km } from '../sim/geo'
import { roughly } from '../sim/notify'
import { forecast, lossAt } from '../sim/repair'
import type { AttackKind, Incident, Preset } from '../sim/types'
import { Btn, gameNow, IconBtn, loadTone, nameOf, Num, useTick, type IconT } from './kit'
import { openFon } from './fon/state'
import { openIsp } from './isp/state'
import { clock, clockSec, dayText } from './words'

export const tbps = (v: number) => (v < 1 ? `${int(v * 1000)}\u00a0Гбит/с` : `${v < 10 ? v.toFixed(1).replace('.', ',') : int(v)}\u00a0Тбит/с`)
export const stillOut = (i: Incident, t = gameNow()) => i.impact.people * lossAt(i, t)
export const worst = (l: Incident[]) => l.slice().sort((a, b) => +!!a.start - +!!b.start || b.impact.people - a.impact.people)

export function Top() {
  const s = use(live, v => v.s), slow = use(live, v => v.slow); useTick(1000); if (!s || !slow) return null
  const n = slow.incidents.length, waiting = slow.incidents.filter(i => !i.start).length, now = gameNow(), off = s.demand ? s.offline / s.demand : 0
  const [tone, text] = !n ? (Object.keys(slow.offs).length ? ['manual', `Выключено: ${Object.keys(slow.offs).length}`] : ['ok', 'Сеть работает']) : waiting ? ['bad', `${n} ${plural(n, 'авария', 'аварии', 'аварий')}`] : ['warn', `${n} в ремонте`]
  return <div class="top">
    <button type="button" class="online" aria-label="Статистика" onClick={() => { feel('tap'); nav.open({ k: 'stats' }) }}><Num v={s.online} f={big} class="numeral" /><small>{off > 0.0005 ? <>онлайн, <em>без связи {big(s.offline)}</em></> : 'людей онлайн'}</small></button>
    <div class="top-r">
      <button type="button" class={`state ${tone}`} onClick={() => { feel('tap'); nav.open({ k: n ? 'incidents' : Object.keys(slow.offs).length ? 'offlist' : 'services' }) }}>{n ? <TriangleAlert size={18} /> : tone === 'manual' ? <Power size={18} /> : <ShieldCheck size={18} />}{text}</button>
      <span class="clock" title="Время устройства"><Clock3 size={15} /><span>{dayText(now)}, {clockSec(now)}</span></span>
    </div>
    <button type="button" class="flow" onClick={() => { feel('tap'); nav.open({ k: 'busiest' }) }}><span>Трафик <Num v={s.traffic} f={tbps} /></span><span>Нагрузка <Num v={s.load} f={v => pct(v)} class={loadTone(s.load)} /></span><TrendingUp size={16} /></button>
    <Ticker />
  </div>
}

export function chipState(i: Incident, now: number) {
  const f = forecast(i, now), out = i.impact.people * lossAt(i, now); if (i.atk) { const c = courseOf(i), k = stageAt(c, now); return { out, f, text: !i.start ? `Атака: ${STAGES[k].toLowerCase()}` : f ? `${f.name}, осталось около ${duration(roughly(f.left))}` : '' } }
  return { out, f, text: !i.start ? 'Ждёт ремонта' : f ? `${f.why ?? f.name}, осталось около ${duration(roughly(f.left))}` : '' }
}
export function Chips() {
  const slow = use(live, v => v.slow); useTick(1000); if (!slow?.incidents.length) return null
  const now = gameNow(), l = worst(slow.incidents)
  return <div class="chips">{l.slice(0, 8).map(i => { const c = chipState(i, now); return <button type="button" key={i.id} class={`chip ${i.start ? 'warn' : 'bad'} ${i.atk ? 'atk' : ''}`} onClick={() => { feel('tap'); nav.open({ k: 'inc', id: i.id }) }}><b>{i.title}</b><small>{c.text}</small><span>{c.out > i.impact.people * 0.02 ? <>без связи <b>{big(c.out)}</b></> : i.atk && !i.start ? 'пока почти никто не заметил' : 'люди снова онлайн'}</span>{c.f && <u><i style={{ transform: `scaleX(${c.f.progress})` }} /></u>}</button> })}{l.length > 8 && <button type="button" class="chip more" onClick={() => nav.open({ k: 'incidents' })}><b>Ещё {l.length - 8}</b></button>}</div>
}

export interface Action { name: string; hint?: string; icon: IconT; tone: 'main' | 'bad' | 'plain' | 'manual'; run: () => void }
const repel = (i: Incident) => { sfx('fix'); feel('heavy'); void sim.defend(i.id, ATK[i.kind as AttackKind].acts.repel ? 'repel' : 'isolate'); nav.root({ k: 'inc', id: i.id }) }
/** Starts choosing a place on the globe for a small object. */
export function startPlacing(preset: Preset = 'sites', rack: 0 | 1 | 2 = 1, near?: { lat: number; lon: number }) { ui.set({ placing: { kind: 'mine', preset, rack, a: null, b: null, size: 0 }, stack: [] }); G.v?.setPreview(null); if (near) G.v?.flyTo(near.lat, near.lon, 1.6) }
const HELP: Record<string, Preset> = { cloud: 'sites', dc: 'sites', cdn: 'video', ix: 'video', dns: 'dns' }
/** The most useful thing to do right now: everything the player sees here follows from the state of the world. */
export function mainAction(): Action {
  const { s, slow, w } = live.v, now = gameNow(), inc = slow?.incidents ?? []
  const wait = inc.filter(i => !i.start), hot = worst(wait.filter(i => i.atk))[0], out = inc.filter(i => !i.atk && !i.by && i.impact.people * lossAt(i, now) > 0), fix = (id: string) => { sfx('fix'); feel('heavy'); void sim.fix(id) }
  if (hot && wait.length === 1) return { name: 'Отразить атаку', hint: hot.title, icon: ShieldAlert, tone: 'main', run: () => repel(hot) }
  if (wait.length > 1) return { name: hot ? `Отразить и починить всё (${wait.length})` : `Починить всё (${wait.length})`, hint: 'Ремонт и обход для каждой поломки', icon: hot ? ShieldAlert : Wrench, tone: 'main', run: () => { sfx('fix'); feel('heavy'); void sim.fixAll() } }
  if (wait.length) return { name: 'Починить', hint: wait[0].title, icon: Wrench, tone: 'main', run: () => fix(wait[0].id) }
  if (out.length) { const i = worst(out)[0]; return { name: out.length > 1 ? `Обойти поломки (${out.length})` : 'Обойти поломку', hint: 'Люди вернутся в сеть за минуты, ремонт продолжится', icon: Route, tone: 'main', run: () => { sfx('stage'); if (out.length > 1) void sim.fixAll(); else void sim.bypass(i.target) } } }
  const quiet = inc.filter(i => i.impact.people > 1e6 && now - i.at < 24 * 3600000 && !slow?.said.includes(i.id)).sort((a, b) => b.impact.people - a.impact.people)[0]
  if (quiet) return { name: 'Ответить людям', hint: `Они спрашивают про ${nameOf(quiet.target)}`, icon: MessageCircle, tone: 'main', run: () => nav.open({ k: 'news', tab: 'people', topic: quiet.id }) }
  const offs = Object.values(slow?.offs ?? {}).filter(o => !o.up); if (offs.length) return { name: 'Включить всё обратно', hint: `Выключено вами: ${offs.length}`, icon: Power, tone: 'manual', run: () => { sfx('on'); void sim.allOn() } }
  if (slow?.sandbox === false) return { name: 'Самые загруженные', hint: 'Следите, где станет тяжело', icon: TrendingUp, tone: 'plain', run: () => nav.open({ k: 'busiest' }) }
  const own = w.nodes.filter(n => n.mine), hottest = s ? w.nodes.reduce<{ i: number; v: number }>((b, n, i) => (HELP[n.t] && !n.mine && s.nodeLoad[i] > b.v && !own.some(o => km(o.lat, o.lon, n.lat, n.lon) < 60) ? { i, v: s.nodeLoad[i] } : b), { i: -1, v: 0.74 }) : { i: -1, v: 0 }
  if (hottest.i >= 0) { const n = w.nodes[hottest.i]; return { name: 'Разгрузить узел', hint: `${n.name} занят на ${pct(hottest.v)}. Поставьте рядом стойку`, icon: Star, tone: 'main', run: () => startPlacing(HELP[n.t], 1, n) } }
  if (!own.length) return { name: 'Поставить свой сервер', hint: 'Заработает сразу и ускорит сайты рядом', icon: Star, tone: 'main', run: () => startPlacing() }
  if (slow?.freq === 'off' && slow.atkFreq === 'off') return { name: 'Устроить аварию', hint: 'Случайные сбои сейчас выключены', icon: Zap, tone: 'main', run: () => nav.open({ k: 'chaos' }) }
  return { name: 'Поставить ещё сервер', hint: `У вас ${own.length} ${plural(own.length, 'свой объект', 'своих объекта', 'своих объектов')}. Всё работает`, icon: Star, tone: 'main', run: () => startPlacing() }
}
export function Main() { use(live, v => v.s); const a = mainAction(); return <Btn id="main" icon={a.icon} tone={a.tone} hint={a.hint} class="big" onClick={a.run} sound={false}>{a.name}</Btn> }

export function Dock() {
  const bad = use(live, v => v.s?.apps.reduce((a, x) => a + (x ? 1 : 0), 0) ?? 0), slow = use(live, v => v.slow), placing = use(ui, u => u.placing), picking = use(ui, u => u.picking); if (placing || picking) return null
  return <div class="dock"><Chips /><Main /><nav><Tab icon={Globe} name="Сайты" k="sites" n={bad} /><Tab icon={RadioTower} name="Провайдер" run={openIsp} /><Tab icon={Hammer} name="Построить" k="build" /><Tab icon={Smartphone} name="Смартфоны" run={openFon} /><Tab icon={Menu} name="Меню" k="menu" /></nav>{slow?.sandbox === false && <ScenarioBar />}</div>
}
function Tab({ icon: I, name, k, run, n = 0 }: { icon: IconT; name: string; k?: 'sites' | 'build' | 'layers' | 'stats' | 'menu'; run?: () => void; n?: number }) { return <button type="button" onClick={() => { feel('tap'); sfx('tap'); if (run) run(); else if (k) nav.open({ k }) }}><I size={24} strokeWidth={1.9} /><span>{name}</span>{n > 0 && <em aria-label={`С проблемами: ${n}`}>{n}</em>}</button> }
import { SCENARIOS } from '../sim/scenarios'
import { leaveScenario } from '../app/client'
function ScenarioBar() {
  const r = use(live, v => v.s?.scenario ?? null); if (!r) return null; const d = SCENARIOS.find(x => x.id === r.id)!
  return <div class="scen"><div class="grow"><b>{d.goal}</b><u><i style={{ transform: `scaleX(${r.goal})` }} /></u><small>Осталось {duration(Math.max(0, r.left))}</small></div><IconBtn icon={X} label="Выйти из сценария" onClick={() => void leaveScenario()} /></div>
}
export function SideTools() { const n = use(live, v => (v.slow?.canUndo ? 1 : 0)); return <div class="side"><IconBtn icon={Search} label="Поиск" onClick={() => nav.open({ k: 'search' })} class="glass" /><IconBtn icon={Layers} label="Слои" onClick={() => nav.open({ k: 'layers' })} class="glass" />{n ? <IconBtn icon={Undo2} label="Отменить последнее переключение" onClick={() => { void sim.undo(); toast('Последнее переключение отменено', 'ok') }} class="glass" /> : null}</div> }

/** Urgent news on the main screen. It can be switched off in the settings. */
export function Ticker() {
  const on = use(prefs, p => p.ticker), press = use(live, v => v.slow?.press) ?? [], small = use(ui, u => u.stack.length > 0 || !!u.placing); useTick(20000); if (!on || small) return null
  const now = gameNow(), l = press.filter(a => now - a.t < 75 * 60000 && ['urgent', 'back', 'final', 'record'].includes(a.phase)).slice(-4).reverse(); if (!l.length) return null; const text = l.map(a => `${clock(a.t)} ${a.h}`).join('   •   ')
  return <button type="button" class="ticker" aria-label="Срочные новости" onClick={() => { feel('tap'); nav.open({ k: 'news' }) }}><b><Newspaper size={16} />{l[0].phase === 'urgent' ? 'Срочно' : 'Новости'}</b><span><i key={text} style={{ animationDuration: `${Math.max(14, text.length * 0.17)}s` }}>{text}<u aria-hidden="true">{text}</u></i></span></button>
}

/** New outage while the game is open: a card on top instead of a system notification. */
export function Alert() {
  const a = use(ui, u => u.alert), slow = use(live, v => v.slow), inc = a && slow?.incidents.find(i => i.id === a.id); if (!a) return null
  const close = () => ui.set({ alert: null })
  return <div class="alert" role="alert"><div class="alert-t" onClick={() => { close(); nav.root({ k: 'inc', id: a.id }) }}><Bell size={20} /><span class="grow"><b>{a.title}</b><small>{a.n > 1 ? `И ещё ${a.n - 1}. ` : ''}{a.text}</small></span></div><div class="alert-b">{inc && !inc.start && (inc.atk ? <Btn icon={ShieldAlert} tone="main" onClick={() => { close(); repel(inc) }}>Отразить</Btn> : <Btn icon={Wrench} tone="main" onClick={() => { close(); sfx('fix'); feel('heavy'); void sim.fix(a.id) }}>Починить</Btn>)}<Btn tone="quiet" onClick={() => { close(); nav.root({ k: 'inc', id: a.id }) }}>Подробнее</Btn><IconBtn icon={X} label="Скрыть" onClick={close} /></div></div>
}
export function Toasts() { const l = use(ui, u => u.toasts), alert = use(ui, u => !!u.alert); return <div class={`toasts ${alert ? 'under' : ''}`} aria-live="polite">{l.map(t => <div key={t.id} class={`toast ${t.tone}`}><span>{t.text}</span>{t.act && <button type="button" onClick={() => { t.act!.run(); ui.set({ toasts: ui.v.toasts.filter(x => x.id !== t.id) }) }}>{t.act.name}</button>}</div>)}</div> }
