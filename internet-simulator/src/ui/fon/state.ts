import { feel, nav, sfx, sim, ui } from '../../app/client'
import { G } from '../../app/globe-ref'
import { Store, use } from '../../app/store'
import type { Key } from '../../fon/engine'
import type { WorldMap } from './map'

export type Info = Awaited<ReturnType<typeof sim.fonInfo>>
export type Layer = 'fleet' | 'on' | 'upd' | 'share' | 'stars' | 'compl'
/** What the player looks at in the section of the phone maker. */
export const fon = new Store<{ info: Info | null; layer: Layer }>({ info: null, layer: 'upd' })
export const W: { v: WorldMap | null } = { v: null }
export type Page = 'new' | 'sum' | 'metric' | 'cuts' | 'upds' | 'upd' | 'build' | 'models' | 'model' | 'maker' | 'config' | 'people' | 'lands' | 'land' | 'sell' | 'market' | 'money' | 'faults' | 'events' | 'more' | 'setup' | 'layers' | 'day'
export interface FonScreen { k: 'fon'; p: Page; id?: number; key?: Key; cc?: string; cut?: string; name?: string }
export const go = (p: Page, x: Omit<FonScreen, 'k' | 'p'> = {}) => nav.open({ k: 'fon', p, ...x })
export const root = (p: Page, x: Omit<FonScreen, 'k' | 'p'> = {}) => nav.root({ k: 'fon', p, ...x })
export const useInfo = () => use(fon, s => s.info)
export async function refresh() { fon.set({ info: await sim.fonInfo() }) }
/** An order to the simulation with a sound, after which the numbers are read again. */
export async function run<T>(p: Promise<T>, s: Parameters<typeof sfx>[0] = 'on'): Promise<T> { feel('ok'); sfx(s); const r = await p; await refresh(); void W.v?.sync(); return r }
export function openFon() { nav.close(); ui.set({ mode: 'fon' }); G.v?.pause(true); void refresh().then(() => { if (!fon.v.info?.on) root('new') }) }
export function closeFon() { nav.close(); ui.set({ mode: 'world' }); G.v?.pause(false) }
