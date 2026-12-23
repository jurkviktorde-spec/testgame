import { nav, toast } from '../app/client'
import { APP_IDX, APPS } from '../data/apps'
import { STATUS } from '../sim/apps'
import type { Slow, Snap } from '../worker/host'

/** While the game is open, favourite sites with a bell report on the screen instead of in a notification. */
const seen = new Map<string, number>(); let world = ''
export function watchSites(s: Snap, slow: Slow) {
  if (world !== slow.name || s.skip) { world = slow.name; for (const a of slow.bells) seen.set(a, s.apps[APP_IDX.get(a) ?? 0]); return }
  for (const a of slow.bells) {
    const i = APP_IDX.get(a); if (i === undefined) continue; const st = s.apps[i], was = seen.get(a); seen.set(a, st); if (was === undefined || was === st || (was > 0 && st > 0)) continue
    toast(st ? `${APPS[i].name}: ${STATUS[st].toLowerCase()}` : `${APPS[i].name} снова работает`, st ? 'bad' : 'ok', { name: 'Открыть', run: () => nav.root({ k: 'site', id: 'a:' + a }) })
  }
}
