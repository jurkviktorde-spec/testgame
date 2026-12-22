import { bridge } from '../native/bridge'
import { G } from '../app/globe-ref'
import { big, duration } from '../sim/format'
import type { HistoryItem } from '../sim/types'
import { dateText } from './words'
const T = '"Golos Text Variable",sans-serif', N = '"Sofia Sans Extra Condensed Variable",sans-serif'
/** The picture for sharing: a square globe view and the main figures. */
export function drawCard(h: HistoryItem): HTMLCanvasElement {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!; x.fillStyle = '#0A0F14'; x.fillRect(0, 0, W, H)
  if (G.v) x.drawImage(G.v.shot(h.lat, h.lon, 1080, 760, 2.15), 0, 0); const g = x.createLinearGradient(0, 420, 0, 780); g.addColorStop(0, 'rgba(10,15,20,0)'); g.addColorStop(1, '#0A0F14'); x.fillStyle = g; x.fillRect(0, 420, W, 380)
  x.fillStyle = '#57D3C3'; x.font = `600 34px ${T}`; x.fillText('Симулятор интернета', 64, 90); x.fillStyle = '#E8F1F2'; let size = 62; do x.font = `700 ${size}px ${T}`; while (x.measureText(h.title).width > W - 128 && --size > 34); x.fillText(h.title, 64, 760)
  for (let i = 0; i < 3; i++) star(x, 100 + i * 92, 840, 38, i < h.stars)
  x.fillStyle = '#A9BBC0'; x.font = `500 32px ${T}`; x.fillText(dateText(h.at), 400, 852)
  const f: [string, string][] = [['Людей вернули в сеть', big(h.people)], ['Связь вернулась через', duration(Math.round(h.backMs / 60000) * 60000)], ['Ремонт длился', duration(Math.round(h.repairMs / 60000) * 60000)], ['Устройств задело', big(h.devices)]]
  f.forEach(([a, b], i) => { const X = 64 + (i % 2) * 490, Y = 970 + Math.floor(i / 2) * 170; x.fillStyle = '#A9BBC0'; x.font = `500 30px ${T}`; x.fillText(a, X, Y); x.fillStyle = '#E8F1F2'; x.font = `700 84px ${N}`; x.fillText(b, X, Y + 84) })
  x.fillStyle = '#7F959B'; x.font = `500 26px ${T}`; x.fillText('Авария придумана игрой, настоящий интернет не пострадал', 64, 1310); return c
}
function star(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, on: boolean) { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.44 : r; x.lineTo(cx + q * Math.cos(a), cy + q * Math.sin(a)) } x.closePath(); x.fillStyle = on ? '#57D3C3' : '#22303A'; x.fill() }
export async function shareCard(h: HistoryItem) { await bridge.share(drawCard(h), `${h.title}. Людей снова в сети: ${big(h.people)}. «Симулятор интернета»`, 'internet-simulator') }
