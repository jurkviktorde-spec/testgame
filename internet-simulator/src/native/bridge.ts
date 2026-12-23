import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { monoNow, wallNow } from '../app/time'
import { readClock, type Anchor, type Moment } from '../sim/clock'
import type { NativeAction } from '../sim/types'

/** Everything the game needs from Android. In a browser the same calls work with localStorage, so the game can be tested there. */
interface SimNative {
  load(o: { key: string }): Promise<{ value: string | null }>
  save(o: { key: string; value: string }): Promise<void>
  /** Stores the world and its notification plan together, so that they can never disagree. */
  commit(o: { key: string; state: string; plan: string; done: string }): Promise<void>
  remove(o: { key: string }): Promise<void>
  takeActions(): Promise<{ items: string }>
  clock(): Promise<Moment>
  notifyState(): Promise<{ granted: boolean; asked: boolean; exact: boolean }>
  requestNotify(): Promise<{ granted: boolean }>
  openNotifySettings(): Promise<void>
  haptic(o: { pattern: number[]; amps: number[] }): Promise<void>
  share(o: { data: string; text: string; name: string }): Promise<void>
  testNotify(): Promise<void>
  background(): Promise<void>
  info(): Promise<{ version: string; model: string; android: string }>
  takeOpen(): Promise<{ id: string }>
  addListener(name: 'open', f: (e: { id: string }) => void): Promise<PluginListenerHandle>
  addListener(name: 'back', f: () => void): Promise<PluginListenerHandle>
}
export const native = Capacitor.isNativePlatform()
const plugin = native ? registerPlugin<SimNative>('SimNative') : null
const P = 'isim:'
const ls = { get: (k: string) => { try { return localStorage.getItem(P + k) } catch { return null } }, set: (k: string, v: string) => { try { localStorage.setItem(P + k, v) } catch { /* private mode: the game still runs, it just cannot be kept */ } } }

export const bridge = {
  native,
  async load(key: string): Promise<string | null> { return plugin ? (await plugin.load({ key })).value ?? null : ls.get(key) },
  async save(key: string, value: string) { if (plugin) await plugin.save({ key, value }); else ls.set(key, value) },
  async commit(key: string, state: string, plan: string, done: NativeAction[]) { if (plugin) await plugin.commit({ key, state, plan, done: JSON.stringify(done) }); else { ls.set(key, state); ls.set('plan', plan); if (done.length) ls.set('actions', '[]') } },
  async remove(key: string) { if (plugin) await plugin.remove({ key }); else try { localStorage.removeItem(P + key) } catch { /* nothing to remove */ } },
  async takeActions(): Promise<NativeAction[]> { try { return JSON.parse(plugin ? (await plugin.takeActions()).items : ls.get('actions') ?? '[]') } catch { return [] } },
  /** The time of the device and by how much it was turned by hand. */
  async clock(): Promise<Moment> { if (plugin) return plugin.clock(); let a: Anchor | null = null; try { a = JSON.parse(ls.get('clock') ?? 'null') } catch { /* a broken entry means a new start */ } a = readClock(a, wallNow(), monoNow(), Math.round(performance.timeOrigin)); ls.set('clock', JSON.stringify(a)); return { now: a.wall, skew: a.skew } },
  async notifyState() { return plugin ? plugin.notifyState() : { granted: 'Notification' in window && Notification.permission === 'granted', asked: false, exact: true } },
  async requestNotify(): Promise<boolean> { if (plugin) return (await plugin.requestNotify()).granted; return false },
  async openNotifySettings() { await plugin?.openNotifySettings() },
  haptic(pattern: number[], amps: number[]) { if (plugin) void plugin.haptic({ pattern, amps }); else navigator.vibrate?.(pattern) },
  async share(canvas: HTMLCanvasElement, text: string, name: string) {
    const data = canvas.toDataURL('image/png')
    if (plugin) { await plugin.share({ data: data.slice(data.indexOf(',') + 1), text, name }); return }
    const a = document.createElement('a'); a.href = data; a.download = name + '.png'; a.click()
  },
  async testNotify() { await plugin?.testNotify() },
  async background() { await plugin?.background() },
  async info() { return plugin ? plugin.info() : { version: '1.2.0', model: 'браузер', android: '' } },
  async takeOpen() { return plugin ? (await plugin.takeOpen()).id : '' },
  onOpen(f: (id: string) => void) { void plugin?.addListener('open', e => f(e.id)) },
  onBack(f: () => void) { void plugin?.addListener('back', f) },
}
