import { api, running, snap, tick } from './host'
type Msg = { n: number; m: keyof typeof api; a: unknown[] }
const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t)
let last = performance.now(), sent = 0, queue: Promise<void> = Promise.resolve()
function push(force = false) { const s = snap(force); sent = performance.now(); post({ snap: s }, [s.nodeLoad.buffer, s.nodeState.buffer, s.segLoad.buffer, s.segDown.buffer, s.users.buffer, s.off.buffer, s.latencyBy.buffer, s.loadBy.buffer, s.apps.buffer]) }
const quiet = new Set<string>(['card', 'series', 'uptimeSeries', 'uptime', 'marks', 'ranking', 'uptimeLayer', 'busiest', 'services', 'statistics', 'historyItem', 'curve', 'sites', 'site', 'siteFns', 'siteChain', 'siteSeries', 'probe', 'siteHits', 'siteFnList', 'achievements', 'cut', 'group', 'forecast', 'save'])
self.onmessage = (e: MessageEvent<Msg>) => {
  const { n, m, a } = e.data
  queue = queue.then(async () => {
    try { const r = await (api[m] as (...x: unknown[]) => unknown)(...a); post({ n, r }); if (!quiet.has(m)) { if (m === 'start' || m === 'back') last = performance.now(); push(m === 'start') } } catch (err) { post({ n, err: String((err as Error)?.stack ?? err) }) }
  })
}
setInterval(() => {
  if (!running()) { last = performance.now(); return }
  const now = performance.now(), real = Math.min(1000, now - last); last = now
  try { tick(real) } catch (err) { post({ crash: String((err as Error)?.stack ?? err) }) }
  if (now - sent > 230) push()
}, 100)
