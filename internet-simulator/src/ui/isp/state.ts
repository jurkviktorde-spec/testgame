import { feel, nav, sfx, sim, ui } from '../../app/client'
import { G } from '../../app/globe-ref'
import { Store, use } from '../../app/store'
import type { Layer } from '../../isp/paint'
import type { Key } from '../../isp/engine'
import type { FlatMap } from './map'

export type Info = Awaited<ReturnType<typeof sim.ispInfo>>
export type LandView = Awaited<ReturnType<typeof sim.ispLand>>
/** What the player looks at in the provider's section. */
export const isp = new Store<{ b: number; cc: string; layer: Layer | 'none'; people: boolean; rival: string; info: Info | null; land: LandView | null; draw: 'cover' | 'home' | null; ver: number }>({ b: 0, cc: '', layer: 'sig', people: false, rival: '', info: null, land: null, draw: null, ver: 0 })
export const M: { v: FlatMap | null } = { v: null }
export type Page = 'new' | 'enter' | 'sum' | 'tariffs' | 'tariff' | 'clients' | 'more' | 'net' | 'home' | 'money' | 'metric' | 'cuts' | 'market' | 'web' | 'faults' | 'towers' | 'tower' | 'zone' | 'place' | 'layers' | 'setup' | 'area' | 'holes' | 'crowd' | 'grow' | 'events' | 'licences'
export interface IspScreen { k: 'isp'; p: Page; id?: number; key?: Key; lat?: number; lon?: number; poly?: number[]; kind?: 'm' | 'h' | 'b'; cut?: string; name?: string }
export const go = (p: Page, x: Omit<IspScreen, 'k' | 'p'> = {}) => nav.open({ k: 'isp', p, ...x })
export const root = (p: Page, x: Omit<IspScreen, 'k' | 'p'> = {}) => nav.root({ k: 'isp', p, ...x })
export const at = () => [isp.v.b, isp.v.cc] as [number, string]
export const useLand = () => use(isp, s => s.land)
/** Reads the provider again, at once after every order. */
export async function refresh() {
  const info = await sim.ispInfo(); let { b, cc } = isp.v; const br = info.brands.find(x => x.i === b) ?? info.brands[0]; b = br?.i ?? 0; cc = br?.lands.find(l => l.cc === cc)?.cc ?? br?.lands[0]?.cc ?? ''
  const land = b ? await sim.ispLand(b, cc) : null; if (isp.v.b !== b || isp.v.cc !== cc) isp.set({ b, cc }); isp.set({ info, land, ver: isp.v.ver + 1 })
}
/** An order to the simulation with a sound, after which all numbers are read again. */
export async function run<T>(p: Promise<T>, s: Parameters<typeof sfx>[0] = 'on'): Promise<T> { feel('ok'); sfx(s); const r = await p; await refresh(); void M.v?.sync(); return r }
export function openIsp() { nav.close(); ui.set({ mode: 'isp' }); G.v?.pause(true); void refresh().then(() => { if (!isp.v.info?.brands.length) root('new') }) }
export function closeIsp() { nav.close(); isp.set({ draw: null }); ui.set({ mode: 'world' }); G.v?.pause(false) }
export function choose(b: number, cc: string) { isp.set({ b, cc, land: null }); void refresh().then(() => { void M.v?.sync(); void M.v?.home() }) }
