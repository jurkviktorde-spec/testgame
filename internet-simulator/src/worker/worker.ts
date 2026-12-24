import { monoNow, wallNow } from '../app/time'
import { api, behind, running, snap, tick } from './host'
type Msg = { n: number; m: keyof typeof api; a: unknown[] }
const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t)
let last = monoNow(), wall = wallNow(), asked = 0, sent = 0, queue: Promise<void> = Promise.resolve()
function push(force = false) { const s = snap(force); sent = monoNow(); post({ snap: s }, [s.nodeLoad.buffer, s.nodeState.buffer, s.segLoad.buffer, s.segDown.buffer, s.users.buffer, s.off.buffer, s.latencyBy.buffer, s.loadBy.buffer, s.apps.buffer]) }
const quiet = new Set<string>(['fonInfo', 'fonCountries', 'fonMap', 'fonLand', 'fonRegions', 'fonModel', 'fonGuess', 'fonUpd', 'fonBuild', 'fonCfg', 'fonReviews', 'fonOpinion', 'fonSeries', 'fonBars', 'fonCut', 'fonMarket', 'fonDay', 'fonTypes', 'ispInfo', 'ispTowns', 'ispLabels', 'ispCountries', 'ispLand', 'ispStations', 'ispStation', 'ispPlan', 'ispHoles', 'ispInside', 'ispBounds', 'ispTile', 'ispTileSize', 'ispPlace', 'ispTest', 'ispZones', 'ispTariffs', 'ispBlank', 'ispPrice', 'ispForecast', 'ispCut', 'ispMarket', 'ispSeries', 'ispBars', 'ispShareSeries', 'ispCosts', 'ispSites', 'ispConst', 'card', 'series', 'uptimeSeries', 'uptime', 'marks', 'ranking', 'uptimeLayer', 'busiest', 'services', 'statistics', 'historyItem', 'entrySites', 'curve', 'sites', 'site', 'siteFns', 'siteChain', 'siteSeries', 'probe', 'siteHits', 'siteFnList', 'achievements', 'cut', 'group', 'forecast', 'save', 'atk', 'hostile', 'battle', 'mine', 'nearby', 'answers', 'topics', 'feelings', 'feeling', 'moodSeries', 'label', 'guards', 'victim'])
self.onmessage = (e: MessageEvent<Msg>) => {
  const { n, m, a } = e.data
  queue = queue.then(async () => {
    try { const r = await (api[m] as (...x: unknown[]) => unknown)(...a); post({ n, r }); if (!quiet.has(m)) { if (m === 'start' || m === 'back') { last = monoNow(); wall = wallNow(); asked = 0 } push(m === 'start') } } catch (err) { post({ n, err: String((err as Error)?.stack ?? err) }) }
  })
}
/** The world follows the clock of the device. If that clock jumps, or the device has slept, the page asks Android what really happened and calls `back`. */
setInterval(() => {
  const m = monoNow(), w = wallNow(), passed = m - last, turned = w - wall; last = m; wall = w
  if (!running()) { asked = 0; return }
  if (asked) { if (m - asked > 4000) { asked = m; post({ jump: 1 }) } return }
  if (Math.abs(turned - passed) > 3000 || behind(w) > 90000) { asked = m; post({ jump: 1 }); return }
  const real = behind(w); if (real > 0) try { tick(real) } catch (err) { post({ crash: String((err as Error)?.stack ?? err) }) }
  if (m - sent > 230) push()
}, 100)
