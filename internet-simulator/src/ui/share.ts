import { bridge } from '../native/bridge'
import { sim } from '../app/client'
import { G } from '../app/globe-ref'
import { big, duration } from '../sim/format'
import type { Article, HistoryItem } from '../sim/types'
import { OUTLETS } from '../data/phrases'
import { clock, dateText } from './words'
const T = '"Golos Text Variable",sans-serif', N = '"Sofia Sans Extra Condensed Variable",sans-serif'
/** The picture for sharing: a square globe view and the main figures. */
export function drawCard(h: HistoryItem, cost = ''): HTMLCanvasElement {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!; x.fillStyle = '#0A0F14'; x.fillRect(0, 0, W, H)
  if (G.v) x.drawImage(G.v.shot(h.lat, h.lon, 1080, 760, 2.15), 0, 0); const g = x.createLinearGradient(0, 420, 0, 780); g.addColorStop(0, 'rgba(10,15,20,0)'); g.addColorStop(1, '#0A0F14'); x.fillStyle = g; x.fillRect(0, 420, W, 380)
  x.fillStyle = '#57D3C3'; x.font = `600 34px ${T}`; x.fillText('Симулятор интернета', 64, 90); x.fillStyle = '#E8F1F2'; let size = 62; do x.font = `700 ${size}px ${T}`; while (x.measureText(h.title).width > W - 128 && --size > 34); x.fillText(h.title, 64, 760)
  for (let i = 0; i < 3; i++) star(x, 100 + i * 92, 840, 38, i < h.stars)
  x.fillStyle = '#A9BBC0'; x.font = `500 32px ${T}`; x.fillText(dateText(h.at), 400, 852)
  const f: [string, string][] = [[h.atk ? 'Людей задело' : 'Людей вернули в сеть', big(h.people)], [h.atk ? 'Атака длилась' : 'Связь вернулась через', duration(Math.round((h.atk ? h.end - h.at : h.backMs) / 60000) * 60000)], h.atk ? ['Украдено записей', big(h.loot ?? 0)] : ['Ремонт длился', duration(Math.round(h.repairMs / 60000) * 60000)], cost ? ['Ущерб людям', cost] : ['Устройств задело', big(h.devices)]]
  f.forEach(([a, b], i) => { const X = 64 + (i % 2) * 490, Y = 970 + Math.floor(i / 2) * 170; x.fillStyle = '#A9BBC0'; x.font = `500 30px ${T}`; x.fillText(a, X, Y); x.fillStyle = '#E8F1F2'; x.font = `700 84px ${N}`; x.fillText(b, X, Y + 84) })
  x.fillStyle = '#7F959B'; x.font = `500 26px ${T}`; stamp(x, W, H); return c
}
/** Every picture that leaves the game says that it is not real news. */
export const MARK = 'Симуляция, не настоящие новости'
function stamp(x: CanvasRenderingContext2D, W: number, H: number) { x.fillStyle = '#FFB347'; x.fillRect(0, H - 84, W, 84); x.fillStyle = '#241500'; x.font = `700 36px ${T}`; x.fillText(MARK, 64, H - 30) }
function wrap(x: CanvasRenderingContext2D, s: string, w: number): string[] { const out: string[] = []; let l = ''; for (const q of s.split(' ')) { if (l && x.measureText(l + ' ' + q).width > w) { out.push(l); l = q } else l = l ? l + ' ' + q : q } if (l) out.push(l); return out }
/** A page of an invented newspaper. */
export function drawNews(a: Article): HTMLCanvasElement {
  const W = 1080, H = 1350, c = document.createElement('canvas'), x = c.getContext('2d')!, o = OUTLETS[a.by], yellow = a.by === 3; c.width = W; c.height = H; x.fillStyle = yellow ? '#FFE14D' : '#0A0F14'; x.fillRect(0, 0, W, H)
  if (G.v) x.drawImage(G.v.shot(a.lat, a.lon, 1080, 600, a.ent ? 1.7 : 2.9), 0, 130); const ink = yellow ? '#1A1400' : '#E8F1F2', dim = yellow ? '#4A3D00' : '#A9BBC0'
  x.fillStyle = ink; x.font = `700 46px ${T}`; x.fillText(o.name, 64, 84); x.fillStyle = dim; x.font = `500 28px ${T}`; const when = `${dateText(a.t)}, ${clock(a.t)}`; x.fillText(when, W - 64 - x.measureText(when).width, 82)
  let size = 66, l: string[]; do { x.font = `700 ${size}px ${T}`; l = wrap(x, a.h, W - 128) } while (l.length > 4 && (size -= 4) > 40); x.fillStyle = ink; let y = 830; for (const s of l) { x.fillText(s, 64, y); y += size * 1.16 }
  x.fillStyle = dim; x.font = `500 36px ${T}`; y += 14; for (const s of wrap(x, a.x, W - 128).slice(0, 5)) { x.fillText(s, 64, y); y += 48 } x.fillStyle = yellow ? '#1A1400' : '#57D3C3'; x.font = `600 28px ${T}`; x.fillText('Симулятор интернета', 64, H - 110); stamp(x, W, H); return c
}
export async function shareNews(a: Article) { await bridge.share(drawNews(a), `${a.h}. ${MARK}. «Симулятор интернета»`, 'internet-simulator-news') }
function star(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, on: boolean) { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.44 : r; x.lineTo(cx + q * Math.cos(a), cy + q * Math.sin(a)) } x.closePath(); x.fillStyle = on ? '#57D3C3' : '#22303A'; x.fill() }
export async function shareCard(h: HistoryItem) { const c = await sim.labCost(h.id); await bridge.share(drawCard(h, c && c.usd >= 1000 ? `${big(c.usd)} $` : ''), `${h.title}. Людей снова в сети: ${big(h.people)}. ${MARK}. «Симулятор интернета»`, 'internet-simulator') }
