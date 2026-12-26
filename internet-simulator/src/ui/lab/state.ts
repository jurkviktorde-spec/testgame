import { feel, nav, sfx, sim, toast, ui } from '../../app/client'
import { G } from '../../app/globe-ref'
import { Store, use } from '../../app/store'
import { BLANK } from '../../lab/data'
import type { Build, Sec } from '../../lab/types'
import type { Layer } from '../../worker/lab'
import type { WorldMap } from './map'

export type Info = Awaited<ReturnType<typeof sim.labInfo>>
export type Brief = Info['list'][number]
/** What the player looks at in the section of viruses and damage. */
export const lab = new Store<{ info: Info | null; layer: Layer; of: string /* a virus or a sector */; draft: Build }>({ info: null, layer: 'inf', of: '', draft: structuredClone(BLANK) })
export const W: { v: WorldMap | null } = { v: null }
export type Page = 'new' | 'tune' | 'vir' | 'list' | 'cmp' | 'cuts' | 'land' | 'atk' | 'atks' | 'op' | 'life' | 'sec' | 'first' | 'bills' | 'loss' | 'layers' | 'more' | 'how'
export interface LabScreen { k: 'lab'; p: Page; id?: string; cc?: string }
export const go = (p: Page, x: Omit<LabScreen, 'k' | 'p'> = {}) => nav.open({ k: 'lab', p, ...x })
export const root = (p: Page, x: Omit<LabScreen, 'k' | 'p'> = {}) => nav.root({ k: 'lab', p, ...x })
/** A page of this section from any other screen. */
export function toLab(p: Page, id?: string) { if (ui.v.mode !== 'lab') openLab(); setTimeout(() => root(p, { id }), 30) }
export const useInfo = () => use(lab, s => s.info)
export async function refresh() { lab.set({ info: await sim.labInfo() }) }
/** An order to the simulation with a sound, after which the numbers are read again. A text in the answer is the reason why it did not work. */
export async function run<T>(p: Promise<T>, s: Parameters<typeof sfx>[0] = 'on'): Promise<T> { feel('ok'); sfx(s); const r = await p; if (typeof r === 'string' && r) toast(r, 'info'); await refresh(); void W.v?.sync(); return r }
export const paint = (layer: Layer, of = '') => lab.set({ layer, of })
export function openLab(p: 'list' | 'life' = 'list') { nav.close(); paint(p === 'life' ? 'dmg' : 'inf'); ui.set({ mode: 'lab' }); G.v?.pause(true); void refresh().then(() => { if (p === 'life') root('life') }) }
export function closeLab() { nav.close(); ui.set({ mode: 'world' }); G.v?.pause(false) }
/** From a page of this section to a place on the globe. */
export function toWorld(id: string) { ui.set({ mode: 'world' }); G.v?.pause(false); nav.root(id.startsWith('a:') ? { k: 'site', id: id.split(':').slice(0, 2).join(':') } : { k: 'object', id }) }
/** Everything that a cause of damage leads to. */
export function openCause(i: string) { if (i.startsWith('v')) go('vir', { id: i }); else if (i.startsWith('o')) go('op', { id: i }); else if (i.startsWith('x:')) nav.open({ k: 'offlist' }); else if (i.startsWith('a:')) nav.open({ k: 'site', id: i.split(':').slice(0, 2).join(':') }); else nav.open({ k: 'inc', id: i }) }
export type { Layer, Sec }
