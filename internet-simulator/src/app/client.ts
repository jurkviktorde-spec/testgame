import data from '../data/world.json'
import { bridge } from '../native/bridge'
import { FREQ_NAME } from '../ui/words'
import { DEFAULTS, type Settings } from '../sim/settings'
import type { SimEvent } from '../sim/sim'
import type { HistoryItem, Mine, NativeAction, WorldData } from '../sim/types'
import { World } from '../sim/world'
import type { FonScreen } from '../ui/fon/state'
import type { IspScreen } from '../ui/isp/state'
import type { Api, Away, Slow, Snap } from '../worker/host'
import { audio, type Sfx } from './audio'
import { Store } from './store'
import { wallNow } from './time'

export const worldData = data as unknown as WorldData
export type Screen =
  | { k: 'object'; id: string } | { k: 'inc'; id: string } | { k: 'result'; item: HistoryItem } | { k: 'cluster'; ids: string[]; name: string } | { k: 'uptime'; id: string } | { k: 'job'; id: string } | { k: 'parts'; id: string }
  | { k: 'search'; pick?: 'compare' }
  | { k: 'sites'; pick?: 'break' } | { k: 'site' | 'probe' | 'breakit'; id: string } | { k: 'country'; id: string; slot: 'a' | 'b' }
  | { k: 'menu' | 'layers' | 'build' | 'stats' | 'busiest' | 'offlist' | 'chaos' | 'scenarios' | 'awards' | 'saves' | 'world' | 'settings' | 'about' | 'pro' | 'incidents' | 'ratings' | 'services' | 'notify' | 'rules' | 'bulk' | 'multi' | 'jobs' | 'mine' | 'people' | 'moods' }
  | IspScreen | FonScreen
  | { k: 'news'; tab?: 'press' | 'people'; topic?: string } | { k: 'mood'; id: string } | { k: 'train'; id?: string }
export interface Placing { kind: 'dc' | 'cable' | 'mine'; preset?: Mine['preset']; rack?: Mine['size']; name?: string; move?: string /* an own object that is being moved */; count?: number; a: { lat: number; lon: number; cc: string; city: string; id?: string } | null; b: { lat: number; lon: number; cc: string; city: string; id?: string } | null; size: number }
export interface SlotInfo { id: string; name: string; at: number; fixed: number; days: number; freq: string }
export interface Toast { id: number; text: string; tone: 'ok' | 'info' | 'bad'; act?: { name: string; run: () => void } }
export interface UI { mode: 'world' | 'isp' | 'fon'; ready: boolean; error: string; stack: Screen[]; toasts: Toast[]; alert: { id: string; title: string; text: string; n: number } | null; away: Away | null; placing: Placing | null; picking: boolean; picked: string[]; ask: 'notify' | null; tour: number; compare: string[]; end: 'win' | 'lose' | null }
interface Progress { ach: Record<string, number>; scen: Record<string, number> }

export const live = new Store<{ s: Snap | null; slow: Slow | null; w: World }>({ s: null, slow: null, w: new World(worldData, { nodes: [], cables: [], sites: [], land: [], sats: [] }) })
export const ui = new Store<UI>({ mode: 'world', ready: false, error: '', stack: [], toasts: [], alert: null, away: null, placing: null, picking: false, picked: [], ask: null, tour: 0, compare: [], end: null })
export const prefs = new Store<Settings>(structuredClone(DEFAULTS))
export const prog = new Store<Progress>({ ach: {}, scen: {} })
export const slots = new Store<{ active: string; list: SlotInfo[] }>({ active: 'slot1', list: [] })

// ---------------------------------------------------------------- messages to the simulation
const worker = new Worker(new URL('../worker/worker.ts', import.meta.url), { type: 'module' })
let n = 0; const wait = new Map<number, [(v: never) => void, (e: Error) => void]>(), listeners = new Set<(e: SimEvent) => void>(), snapSubs = new Set<(s: Snap, slow: Slow) => void>()
type Fn = (...a: never[]) => unknown
export const sim = new Proxy({} as { [K in keyof Api]: Api[K] extends Fn ? (...a: Parameters<Api[K]>) => Promise<Awaited<ReturnType<Api[K]>>> : never }, { get: (_, m: string) => (...a: unknown[]) => new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); worker.postMessage({ n: id, m, a }) }) })
worker.onmessage = (e: MessageEvent<{ n?: number; r?: never; err?: string; snap?: Snap; crash?: string; jump?: 1 }>) => {
  const m = e.data
  if (m.n) { const w = wait.get(m.n); wait.delete(m.n); if (m.err) { console.error(m.err); w?.[1](new Error(m.err)) } else w?.[0](m.r as never); return }
  if (m.crash) { console.error('sim', m.crash); return }
  if (m.jump) { void catchUp(); return }
  if (!m.snap) return
  const s = m.snap, slow = s.slow ?? live.v.slow; if (!slow) return
  let w = live.v.w; const c = slow.custom; if (s.slow && s.slow.rev !== own) { own = s.slow.rev; w = new World(worldData, c) }
  live.set({ s, slow, w }); for (const f of snapSubs) f(s, slow); for (const x of s.events) for (const f of listeners) f(x)
}
worker.onerror = e => { console.error('worker', e.message); ui.set({ error: e.message || 'Симуляция не запустилась' }) }
let own = 0
export const onEvent = (f: (e: SimEvent) => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const onSnap = (f: (s: Snap, slow: Slow) => void) => { snapSubs.add(f); return () => { snapSubs.delete(f) } }
export const isScenario = () => live.v.slow?.sandbox === false

// ---------------------------------------------------------------- screens
export const nav = {
  open(x: Screen) { const st = ui.v.stack, top = st[st.length - 1]; if (top && JSON.stringify(top) === JSON.stringify(x)) return; ui.set({ stack: [...st, x].slice(-8) }) },
  /** Starts a new chain of screens: used when the player taps something on the globe. */
  root(x: Screen) { ui.set({ stack: [x] }) },
  back() { ui.set({ stack: ui.v.stack.slice(0, -1) }) },
  close() { ui.set({ stack: [] }) },
}
let tn = 0
export function toast(text: string, tone: Toast['tone'] = 'info', act?: Toast['act']) { const t = { id: ++tn, text, tone, act }; ui.set({ toasts: [...ui.v.toasts.filter(x => x.text !== text), t].slice(-2) }); setTimeout(() => dropToast(t.id), act ? 8000 : 4200) }
export const dropToast = (id: number) => { if (ui.v.toasts.some(t => t.id === id)) ui.set({ toasts: ui.v.toasts.filter(t => t.id !== id) }) }
export function feel(kind: 'tap' | 'ok' | 'alarm' | 'heavy') { if (!prefs.v.vibrate) return; const [p, a] = { tap: [[12], [70]], ok: [[18, 60, 26], [110, 0, 170]], alarm: [[60, 80, 60], [190, 0, 190]], heavy: [[40], [220]] }[kind]; bridge.haptic(p, a) }
export const sfx = (x: Sfx) => audio.play(x)

// ---------------------------------------------------------------- settings and saves
export function setPrefs(p: Partial<Settings>) { prefs.set(p); audio.set({ sound: prefs.v.sound, ambient: prefs.v.ambient, volume: prefs.v.volume }); void bridge.save('settings', JSON.stringify(prefs.v)); if (p.notify) void save() }
export function setProg(p: Partial<Progress>) { prog.set(p); void bridge.save('progress', JSON.stringify(prog.v)) }
const saveSlots = () => bridge.save('slots', JSON.stringify(slots.v))
let pending: NativeAction[] = [], busy: Promise<void> = Promise.resolve(), hidden = false, parked = false
/** Stores the world and the notification plan. `pause` when the game goes to the background. */
export function save(pause = false): Promise<void> {
  busy = busy.then(async () => {
    if (!ui.v.ready || !live.v.slow || !live.v.slow.sandbox) { if (pause) await sim.save({ now: wallNow(), set: prefs.v.notify, pause: true }); return }
    const r = await sim.save({ now: wallNow(), set: prefs.v.notify, pause }); if (!r.state) return
    const done = pending; pending = []; await bridge.commit(slots.v.active, r.state, r.plan, done); await noteSlot()
  }).catch(e => { console.error('save', e) }); return busy
}
async function noteSlot() { const s = live.v.slow!, st = await sim.statistics(), info: SlotInfo = { id: slots.v.active, name: s.name, at: wallNow(), fixed: st.fixed, days: (st.now - st.since) / 86400000, freq: FREQ_NAME[s.freq] }; slots.set({ list: [...slots.v.list.filter(x => x.id !== info.id), info].sort((a, b) => a.id.localeCompare(b.id)) }); await saveSlots() }
async function begin(slot: string, fresh = false, name = 'Мой интернет') {
  const state = fresh ? null : await bridge.load(slot), actions = fresh ? [] : await bridge.takeActions(), at = await bridge.clock(); own = -1
  const away = await sim.start({ slot, state, ...at, actions, name }); await sim.grantAch(prog.v.ach); pending = actions; slots.set({ active: slot }); return away
}
const showAway = (a: Away | null) => { if (a && a.to - a.from > 120000 && !ui.v.placing) ui.set({ away: a }) }
export async function boot() {
  const parse = <T,>(v: string | null, d: T): T => { try { return v ? { ...d, ...JSON.parse(v) } : d } catch { return d } }
  const st = parse<Settings>(await bridge.load('settings'), structuredClone(DEFAULTS)); st.notify = { ...DEFAULTS.notify, ...st.notify }; prefs.set(st); audio.set({ sound: st.sound, ambient: st.ambient, volume: st.volume })
  prog.set(parse(await bridge.load('progress'), { ach: {}, scen: {} })); slots.set(parse(await bridge.load('slots'), { active: 'slot1', list: [] as SlotInfo[] }))
  const away = await begin(slots.v.active); ui.set({ ready: true, tour: st.tutorialDone ? 0 : 1 }); showAway(away); void save()
  setInterval(() => { if (!hidden) void save() }, 25000)
  document.addEventListener('visibilitychange', () => void visible(document.visibilityState === 'visible'))
  window.addEventListener('pagehide', () => void visible(false))
}
async function visible(v: boolean) {
  if (v === !hidden) return; hidden = !v; audio.pause(hidden)
  if (hidden) { await save(true); return }
  await busy; await catchUp()
}
/** Brings the world to the time of the device: after a rest in the background, a sleep, or when somebody has turned the clock. */
async function catchUp() {
  const actions = isScenario() ? [] : await bridge.takeActions(), at = await bridge.clock(); pending = pending.concat(actions); const away = await sim.back({ ...at, actions }); if (!isScenario()) { showAway(away); void save() }
}
export async function switchSlot(id: string, fresh = false, name?: string) { await save(true); if (fresh) await bridge.remove(id); ui.set({ stack: [], away: null, alert: null, end: null }); live.set({ s: live.v.s, slow: null }); const a = await begin(id, fresh, name); showAway(a); await save() }
export async function deleteSlot(id: string) { await bridge.remove(id); slots.set({ list: slots.v.list.filter(x => x.id !== id) }); await saveSlots() }
/** The sandbox waits while a scenario is played and then continues as if the game had been closed. */
export async function playScenario(id: string) { if (!isScenario()) { await save(true); parked = true } ui.set({ stack: [], alert: null, end: null }); own = -1; await sim.start({ slot: 'scenario', state: null, ...(await bridge.clock()), actions: [], name: 'Сценарий', scenario: id }) }
export async function leaveScenario() { if (!parked && !isScenario()) return; parked = false; ui.set({ stack: [], alert: null, end: null }); showAway(await begin(slots.v.active)); await save() }
