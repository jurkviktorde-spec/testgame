import { useEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { audio } from '../app/audio'
import { shift, TEST } from '../app/time'
import { boot, feel, live, nav, onEvent, onSnap, prefs, prog, setProg, sfx, sim, toast, ui, type Screen } from '../app/client'
import { G } from '../app/globe-ref'
import { use } from '../app/store'
import { Globe, type Pick } from '../globe/globe'
import { bridge } from '../native/bridge'
import { ACHIEVEMENTS } from '../sim/achievements'
import { big } from '../sim/format'
import { Alert, Dock, SideTools, Toasts, Top } from './hud'
import { Away, Incidents, IncScreen, Result } from './incident'
import { Train } from './attack'
import { nameOf } from './kit'
import { MyServers } from './mine'
import { Mood, Moods, News } from './talk'
import { Cluster, JobScreen, ObjectScreen, Parts } from './object'
import { ProbeScreen } from './probe'
import { BreakSite, CountryPick, Site, Sites } from './sites'
import { watchSites } from './watch'
import { About, AskNotify, Awards, Notify, Saves, ScenarioEnd, Scenarios, Settings, Tour, WorldSettings } from './system'
import { FonPage } from './fon/pages'
import { closeFon, openFon } from './fon/state'
import { FonView } from './fon/view'
import { IspPage } from './isp/pages'
import { closeIsp, isp, openIsp } from './isp/state'
import { IspView } from './isp/view'
import { Ratings, Uptime } from './uptime'
import { Build, Bulk, Busiest, Chaos, flyTo, Jobs, LayersScreen, Legend, MenuScreen, OffList, Picking, placeAt, Placing, Pro, Rules, SearchScreen, Services, setView, Stats, view } from './world'

function show(x: Screen): ComponentChildren {
  switch (x.k) {
    case 'isp': return <IspPage x={x} />; case 'fon': return <FonPage x={x} />
    case 'object': return <ObjectScreen id={x.id} />; case 'inc': return <IncScreen id={x.id} />; case 'result': return <Result item={x.item} />; case 'cluster': return <Cluster ids={x.ids} name={x.name} />; case 'uptime': return <Uptime id={x.id} />; case 'job': return <JobScreen id={x.id} />; case 'parts': return <Parts id={x.id} />
    case 'sites': return <Sites pick={x.pick} />; case 'site': return <Site id={x.id} />; case 'probe': return <ProbeScreen id={x.id} />; case 'breakit': return <BreakSite id={x.id} />; case 'country': return <CountryPick slot={x.slot} id={x.id} />
    case 'menu': return <MenuScreen />; case 'layers': return <LayersScreen />; case 'build': return <Build />; case 'stats': return <Stats />; case 'search': return <SearchScreen pick={x.pick} />; case 'busiest': return <Busiest />; case 'offlist': return <OffList />; case 'chaos': return <Chaos />; case 'scenarios': return <Scenarios />; case 'awards': return <Awards />; case 'news': return <News key={`${x.tab}${x.topic}`} tab={x.tab} topic={x.topic} />; case 'people': return <News tab="people" />; case 'moods': return <Moods />; case 'mood': return <Mood id={x.id} />; case 'mine': return <MyServers />; case 'train': return <Train id={x.id} />; case 'saves': return <Saves />
    case 'world': return <WorldSettings />; case 'settings': return <Settings />; case 'about': return <About />; case 'pro': return <Pro />; case 'incidents': return <Incidents />; case 'ratings': return <Ratings />; case 'services': return <Services />; case 'notify': return <Notify />; case 'rules': return <Rules />; case 'bulk': return <Bulk />; case 'jobs': return <Jobs />; case 'multi': return null
  }
}
/** Screens about one place stay low so that the globe is visible; lists and charts are taller. */
const SMALL = new Set(['object', 'inc', 'cluster', 'job', 'layers', 'build', 'result', 'mood']), ISP_SMALL = new Set(['tower', 'place', 'zone', 'crowd', 'area', 'layers', 'holes']), FON_SMALL = new Set(['land', 'layers']), landscape = () => window.innerWidth > window.innerHeight
function Sheet() {
  const st = use(ui, u => u.stack), top = st[st.length - 1], el = useRef<HTMLDivElement>(null), [tall, setTall] = useState(false), drag = useRef<{ y: number; h: number; t: number; moved: boolean } | null>(null), key = top ? JSON.stringify(top.k === 'result' ? { k: 'result', i: top.item.id } : top) : '', small = top && (SMALL.has(top.k) || (top.k === 'isp' && ISP_SMALL.has(top.p)) || (top.k === 'fon' && FON_SMALL.has(top.p)))
  useEffect(() => { setTall(false) }, [key]); useEffect(() => { const b = el.current?.querySelector('.body'); if (b) b.scrollTop = 0; if (el.current) el.current.style.height = '' }, [key])
  useEffect(() => { pad() }, [key, tall])
  if (!top) return null
  const down = (e: PointerEvent) => { if (landscape() || (e.target as HTMLElement).closest('button,input')) return; drag.current = { y: e.clientY, h: el.current!.offsetHeight, t: performance.now(), moved: false }; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* the finger is already gone */ } }
  const move = (e: PointerEvent) => { const d = drag.current; if (!d) return; const dy = e.clientY - d.y; if (Math.abs(dy) > 5) d.moved = true; if (d.moved) { el.current!.style.transition = 'none'; el.current!.style.height = Math.min(window.innerHeight * 0.93, Math.max(80, d.h - dy)) + 'px' } }
  const up = (e: PointerEvent) => { const d = drag.current; drag.current = null; if (!d) return; const s = el.current!.style, dy = e.clientY - d.y, v = dy / Math.max(1, performance.now() - d.t); s.transition = ''; s.height = ''; if (!d.moved) { if (small) setTall(!tall); return } if (dy > 130 || v > 0.7) { if (tall) setTall(false); else nav.close() } else if (dy < -40 && small) setTall(true) }
  return <div ref={el} class={`sheet ${small && !tall ? 'low' : 'tall'}`} role="dialog" aria-modal="false"><div class="grip" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><i /></div><div class="screen" key={key}>{show(top)}</div></div>
}
/** The globe moves into the part of the screen that is free. */
function pad() {
  const g = G.v; if (!g) return; const st = ui.v.stack, H = window.innerHeight, W = window.innerWidth, sheet = document.querySelector<HTMLElement>('.sheet'), dock = document.querySelector<HTMLElement>('.dock'), top = document.querySelector<HTMLElement>('.top')?.offsetHeight ?? 90
  if (landscape()) { const p = st.length ? Math.min(420, W * 0.52) : 0; g.setPadding({ l: st.length ? 0 : (dock?.offsetWidth ?? 300) + 16, r: p, t: 0, b: 0 }) } else g.setPadding({ l: 0, r: 0, t: top, b: st.length ? Math.min(sheet?.offsetHeight ?? H * 0.6, H * 0.62) : (dock?.offsetHeight ?? 190) })
}
const target = (x: Screen | undefined) => (x && x.k !== 'isp' && x.k !== 'fon' && 'id' in x ? x.id ?? '' : x?.k === 'result' ? x.item.target : '')
export function App() {
  const cv = useRef<HTMLCanvasElement>(null), lab = useRef<HTMLDivElement>(null), ready = use(ui, u => u.ready), error = use(ui, u => u.error), stack = use(ui, u => u.stack), mode = use(ui, u => u.mode), wide = use(ui, u => (u.placing ? 1 : 0) + (u.picking ? 2 : 0)), chips = use(live, v => (v.slow?.incidents.length ?? 0) > 0)
  useEffect(() => {
    const g = new Globe(cv.current!, lab.current!, live.v.w); G.v = g; g.pause(true); if (TEST) (window as unknown as { __g: unknown }).__g = { globe: g, live, ui, nav, sim, prefs, bridge, shift }; g.onTap = tap; let w = live.v.w
    const offSnap = onSnap((s, slow) => { if (live.v.w !== w) { w = live.v.w; g.setWorld(w) } g.update(s, slow); watchSites(s, slow) }), offEv = onEvent(event), unlock = () => { audio.unlock(); }
    window.addEventListener('pointerdown', unlock, { once: true, capture: true }); window.addEventListener('resize', pad); document.addEventListener('visibilitychange', () => g.pause(document.visibilityState === 'hidden' || !ui.v.ready || ui.v.mode !== 'world'))
    void Promise.all([boot(), g.ready]).then(async () => { g.setQuality(prefs.v.quality); g.spin = prefs.v.spin; g.setShow({ clouds: prefs.v.clouds }); pad(); g.pause(document.visibilityState === 'hidden' || ui.v.mode !== 'world'); const id = await bridge.takeOpen(); if (id) openFromNote(id) }).catch(e => ui.set({ error: String(e?.message ?? e) }))
    bridge.onOpen(openFromNote); bridge.onBack(goBack); const war = setInterval(() => { if (document.visibilityState === 'visible' && ui.v.ready && ui.v.mode === 'world') void sim.battle().then(b => g.setBattle(b)).catch(() => {}) }, 1200), t = setInterval(() => { if (view.v.layer === 'uptime') void sim.uptimeLayer().then(u => g.setUptime(u)) }, 8000)
    return () => { offSnap(); offEv(); clearInterval(t); clearInterval(war); g.stop() }
  }, [])
  const top = stack[stack.length - 1]
  useEffect(() => { const id = target(top); G.v?.select(id); if (top?.k === 'inc' || top?.k === 'job') flyTo(top.id); setTimeout(pad, 30) }, [top && JSON.stringify([top.k, target(top)])]); useEffect(() => { setTimeout(pad, 30) }, [wide, ready, chips])
  return <div class={`app ${stack.length ? 'open' : ''} ${mode}`}><div class="stage"><canvas ref={cv} aria-label="Глобус. Точки это дата-центры, линии это кабели" /><div class="labels" ref={lab} aria-hidden="true" /></div>
    {ready && <>{mode === 'isp' ? <IspView /> : mode === 'fon' ? <FonView /> : <><Top /><SideTools /><Legend /><Dock /><Placing /><Picking /></>}<Sheet />{mode === 'world' && <><Tour /><Alert /></>}<Toasts /><Away /><ScenarioEnd /><AskNotify /></>}{!ready && <div class="splash">{error ? <><h1>Не получилось запустить</h1><p>{error}</p></> : <><i /><h1>Симулятор интернета</h1><p>Соединяем континенты…</p></>}</div>}</div>
}
function openFromNote(id: string) { ui.set({ alert: null, away: null }); if (id.startsWith('isp')) { openIsp(); setTimeout(() => nav.root({ k: 'isp', p: 'faults' }), 400); return } if (id.startsWith('fon')) { openFon(); setTimeout(() => nav.root({ k: 'fon', p: 'faults' }), 400); return } if (ui.v.mode !== 'world') closeIsp(); if (live.v.slow?.incidents.some(i => i.id === id)) nav.root({ k: 'inc', id }); else void sim.historyItem(id).then(h => { if (h) { nav.root({ k: 'result', item: h }); G.v?.flyTo(h.lat, h.lon, 1.7) } else if (id) nav.root({ k: 'incidents' }) }) }
function goBack() { const u = ui.v; if (u.ask) return; if (u.away) ui.set({ away: null }); else if (u.placing || u.picking) { ui.set({ placing: null, picking: false, picked: [] }); G.v?.setPreview(null); G.v?.setMulti([]) } else if (isp.v.draw) isp.set({ draw: null }); else if (u.stack.length) nav.back(); else if (u.mode === 'isp') closeIsp(); else if (u.mode === 'fon') closeFon(); else void bridge.background() }
function tap(p: Pick) {
  const u = ui.v; if (u.placing) { if ('lat' in p) { if (p.lat < 91) placeAt(p.lat, p.lon) } else if (p.kind === 'node') { const n = live.v.w.node(p.id)!; placeAt(n.lat, n.lon) } else { const i = live.v.slow?.incidents.find(x => x.id === p.id); if (i) placeAt(i.lat, i.lon) } return }
  if (u.picking) { const ids = p.kind === 'cluster' ? p.nodes : p.kind === 'node' || p.kind === 'cable' ? [p.id] : []; if (!ids.length) return; feel('tap'); const all = ids.every(i => u.picked.includes(i)), next = all ? u.picked.filter(i => !ids.includes(i)) : [...new Set([...u.picked, ...ids])]; ui.set({ picked: next }); G.v?.setMulti(next); return }
  if (p.kind === 'sea') { if (u.stack.length) nav.close(); return } feel('tap'); sfx('tap'); const g = G.v!
  if (p.kind === 'cluster') { if (p.nodes.length > 6 && g.dist > 1.16) { g.flyTo(p.lat, p.lon, 1 + (g.dist - 1) * 0.42); if (u.stack.length) nav.close(); return } nav.root({ k: 'cluster', ids: p.nodes, name: p.name }); g.flyTo(p.lat, p.lon, Math.min(g.dist, 1.4)); return }
  if (p.kind === 'incident') nav.root({ k: 'inc', id: p.id }); else if (p.kind === 'job') nav.root({ k: 'job', id: p.id }); else { nav.root({ k: 'object', id: p.id }); const n = live.v.w.node(p.id); if (n) g.flyTo(n.lat, n.lon, Math.min(g.dist, 2)) }
}
import type { SimEvent } from '../sim/sim'
let burstAt = 0
function event(e: SimEvent) {
  const g = G.v
  switch (e.e) {
    case 'spawn': { sfx('alarm'); feel('alarm'); const old = ui.v.alert, busy = ui.v.stack.some(x => x.k === 'inc'); ui.set({ alert: { id: e.inc.id, title: e.inc.title, text: `${e.inc.text}. Людей: ${big(e.inc.impact.people)}`, n: (old?.n ?? 0) + 1 } }); const id = e.inc.id; setTimeout(() => { if (ui.v.alert?.id === id) ui.set({ alert: null }) }, 9000); if (ui.v.mode === 'world' && !busy && !ui.v.stack.length && !ui.v.placing && !ui.v.picking) g?.flyTo(e.inc.lat, e.inc.lon, 2.9, 1500); break }
    case 'fixing': { if (ui.v.alert?.id === e.id) ui.set({ alert: null }); sfx('weld'); const i = live.v.slow?.incidents.find(x => x.id === e.id); if (i?.byPlayer) { g?.burst(i.lat, i.lon, 0.1); if (!ui.v.stack.length) g?.flyTo(i.lat, i.lon, 1.9) } break }
    case 'stage': sfx(e.text.includes('варива') ? 'weld' : 'stage'); break
    case 'back': { sfx('back'); feel('ok'); const i = live.v.slow?.incidents.find(x => x.id === e.id); if (i) g?.burst(i.lat, i.lon, 0.3); if (e.people > 1000) toast(`Обход работает. Снова в сети ${big(e.people)}`, 'ok'); break }
    case 'resolved': { if (performance.now() - burstAt > 250) { g?.burst(e.item.lat, e.item.lon, 0.36); burstAt = performance.now() } sfx('done'); feel('ok'); if (ui.v.alert?.id === e.item.id) ui.set({ alert: null }); const top = ui.v.stack[ui.v.stack.length - 1]; if (top?.k === 'inc' && top.id === e.item.id) ui.set({ stack: [...ui.v.stack.slice(0, -1), { k: 'result', item: e.item }] }); else if (e.item.byPlayer) toast(`${e.item.atk ? 'Атака отбита' : 'Починено'}: ${nameOf(e.item.target)}`, 'ok', { name: 'Смотреть', run: () => nav.root({ k: 'result', item: e.item }) }); break }
    case 'warn': sfx('warn'); toast(e.text, 'info', { name: 'Открыть', run: () => { flyTo(e.id); nav.root({ k: 'object', id: e.id }) } }); break
    case 'job': sfx('on'); toast(e.text, 'ok'); break
    case 'built': { sfx('build'); feel('ok'); if (ui.v.placing) { setTimeout(() => { const n = live.v.w.node(e.id); if (n) g?.burst(n.lat, n.lon, 0.18) }, 350); break } setTimeout(() => { const n = live.v.w.node(e.id), c = live.v.w.cable(e.id); if (n || c) { flyTo(e.id, 1.7); if (n) g?.burst(n.lat, n.lon, 0.3); nav.root({ k: 'object', id: e.id }) } }, 400); break }
    case 'switched': toast(e.label, 'info', { name: 'Отменить', run: () => { sfx('tap'); void sim.undo() } }); break
    case 'toast': toast(e.text, e.tone); break
    case 'ach': { if (prog.v.ach[e.id]) break; setProg({ ach: { ...prog.v.ach, [e.id]: Date.now() } }); const a = ACHIEVEMENTS.find(x => x.id === e.id); sfx('award'); toast(`Достижение: ${a?.name}`, 'ok', { name: 'Смотреть', run: () => nav.root({ k: 'awards' }) }); break }
    case 'scenario': { const r = live.v.s?.scenario; if (e.result === 'win' && r) setProg({ scen: { ...prog.v.scen, [r.id]: Math.max(prog.v.scen[r.id] ?? 0, r.stars ?? 1) } }); sfx(e.result === 'win' ? 'done' : 'fail'); ui.set({ end: e.result, stack: [] }); break }
  }
}
export { setView }
