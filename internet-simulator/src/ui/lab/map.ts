import flat from '../../data/flat.json'
import { live, sim, worldData } from '../../app/client'
import { big, pct } from '../../sim/format'
import { fon, type Layer } from './state'

const F = flat as unknown as Record<string, number[][]>
const RX = [1, 0.9986, 0.9954, 0.99, 0.9822, 0.973, 0.96, 0.9427, 0.9216, 0.8962, 0.8679, 0.835, 0.7986, 0.7597, 0.7186, 0.6732, 0.6213, 0.5722, 0.5322], RY = [0, 0.062, 0.124, 0.186, 0.248, 0.31, 0.372, 0.434, 0.4958, 0.5571, 0.6176, 0.6769, 0.7346, 0.7903, 0.8435, 0.8936, 0.9394, 0.9761, 1]
/** Robinson projection, the same as in tools/data/phones.py. */
export function robinson(lat: number, lon: number): [number, number] { const a = Math.min(89.999, Math.abs(lat)) / 5, i = Math.floor(a), f = a - i; return [((RX[i] + (RX[i + 1] - RX[i]) * f) * lon * 1000) / 180, -Math.sign(lat) * (RY[i] + (RY[i + 1] - RY[i]) * f) * 507.2] }
/** From dark to light in one hue; the ends are named in the legend. */
export const RAMP: Record<Layer, [string, string, string]> = { fleet: ['#17303a', '#1f7f7a', '#8ff0df'], on: ['#1b2942', '#3567b5', '#b9d4ff'], upd: ['#2a2440', '#6a54c0', '#cfc2ff'], share: ['#17303a', '#1f7f7a', '#8ff0df'], stars: ['#3a2a14', '#a8701a', '#ffd98a'], compl: ['#2c1d22', '#a53a4a', '#ffb0a8'] }
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const mix = (k: Layer, v: number) => { const [a, b, c] = RAMP[k].map(rgb), t = Math.min(1, Math.max(0, v)), p = t < 0.5 ? a : b, q = t < 0.5 ? b : c, f = t < 0.5 ? t * 2 : t * 2 - 1; return `rgb(${p.map((x, i) => Math.round(x + (q[i] - x) * f)).join()})` }
/** Range of a layer: fixed where a share is shown, otherwise by the largest value. */
export const TEXT: Record<Layer, { n: string; x: string; f: (v: number) => string; lo?: number; hi?: number }> = {
  fleet: { n: 'Телефоны у людей', x: 'Ваших телефонов на 1000 жителей', f: v => (v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v) + ''), lo: 0 }, on: { n: 'Пользуются сейчас', x: 'Какая часть людей держит телефон в руках. Видно, где день, а где ночь', f: v => pct(v), lo: 0, hi: 0.45 }, upd: { n: 'Обновились', x: 'Доля телефонов с последним обновлением', f: v => pct(v), lo: 0, hi: 1 },
  share: { n: 'Доля продаж', x: 'Сколько из всех продаваемых телефонов ваши', f: v => pct(v, v < 0.095 ? 1 : 0), lo: 0 }, stars: { n: 'Оценка людей', x: 'Средняя оценка от 1 до 5', f: v => v.toFixed(1).replace('.', ','), lo: 2, hi: 5 }, compl: { n: 'Жалобы', x: 'Жалоб в день на 1000 телефонов', f: v => v.toFixed(2).replace('.', ','), lo: 0 },
}
interface Shape { cc: string; p: Path2D; box: [number, number, number, number]; at: [number, number]; name: string; a: number }
/** A flat map of countries without relief and without 3D. It is drawn only when something has changed; small lights show updates and sales. */
export class WorldMap {
  private base = document.createElement('canvas'); private top = document.createElement('canvas'); private shapes: Shape[] = []; private x = 0; private y = 0; private k = 0.3; private pad = { l: 0, r: 0, t: 0, b: 0 }; private data: Awaited<ReturnType<typeof sim.fonMap>> | null = null; private range = [0, 1]
  private dirty = true; private raf = 0; private last = 0; private dots: { x: number; y: number; t: number; c: string }[] = []; private due = 0; private pulse: [string, number][] = []; private sum = 0; private towns = new Map<string, [number, number, number][]>(); private to: { x: number; y: number; k: number } | null = null; private fingers = new Map<number, [number, number]>(); private moved = false; private pinch = 0; ver = ''; mark = ''
  onTap: (cc: string) => void = () => {}; onLegend: (lo: string, hi: string, ver: string) => void = () => {}
  constructor(private box: HTMLElement) {
    for (const c of [this.base, this.top]) box.appendChild(c)
    const C = new Map(worldData.countries.map(c => [c.cc, c])); for (const cc in F) { const p = new Path2D(); let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const r of F[cc]) { let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; if (i) p.lineTo(x / 10, y / 10); else p.moveTo(x / 10, y / 10); a = Math.min(a, x / 10); c = Math.max(c, x / 10); b = Math.min(b, y / 10); d = Math.max(d, y / 10) } p.closePath() } const q = C.get(cc); this.shapes.push({ cc, p, box: [a, b, c, d], at: q ? robinson(q.lat, q.lon) : [(a + c) / 2, (b + d) / 2], name: q?.name ?? '', a: (c - a) * (d - b) }) }
    for (const c of worldData.countries) this.towns.set(c.cc, c.sites.map(([i, w]) => { const s = worldData.sites[i], p = robinson(s.lat, s.lon); return [p[0], p[1], w] }))
    const E = this.top; E.addEventListener('pointerdown', this.down); E.addEventListener('pointermove', this.move); E.addEventListener('pointerup', this.up); E.addEventListener('pointercancel', this.up); E.addEventListener('wheel', e => { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.offsetX, e.offsetY) }, { passive: false }); this.raf = requestAnimationFrame(this.frame)
  }
  stop() { cancelAnimationFrame(this.raf); this.base.remove(); this.top.remove() }
  setPad(p: { l: number; r: number; t: number; b: number }) { this.pad = p; this.dirty = true }
  resize() { this.dirty = true }
  private get w() { return this.box.clientWidth } private get h() { return this.box.clientHeight }
  private mid(): [number, number] { return [(this.pad.l + this.w - this.pad.r) / 2, (this.pad.t + this.h - this.pad.b) / 2] }
  private least() { return Math.min((this.w - this.pad.l - this.pad.r) / 2030, 0.6) }
  /** The home country in the middle; the height of the world fills the free part of the screen. */
  home(cc: string, fast = false) { const s = this.shapes.find(q => q.cc === cc), k = Math.max(this.least(), Math.min(1.6, (this.h - this.pad.t - this.pad.b) / 760)); this.aim({ x: s?.at[0] ?? 0, y: (s?.at[1] ?? 0) * 0.55, k }, fast) }
  show(cc: string) { const s = this.shapes.find(q => q.cc === cc); if (!s) return; const W = Math.max(30, s.box[2] - s.box[0]), H = Math.max(30, s.box[3] - s.box[1]); this.aim({ x: s.at[0], y: s.at[1], k: Math.min(7, ((this.w - this.pad.l - this.pad.r) / W) * 0.5, ((this.h - this.pad.t - this.pad.b) / H) * 0.6) }) }
  private aim(p: { x: number; y: number; k: number }, fast = false) { this.to = p; if (fast) { Object.assign(this, p); this.to = null } this.dirty = true }
  private zoom(f: number, px: number, py: number) { this.to = null; const [mx, my] = this.mid(), k = Math.min(9, Math.max(this.least(), this.k * f)), wx = this.x + (px - mx) / this.k, wy = this.y + (py - my) / this.k; this.k = k; this.x = wx - (px - mx) / k; this.y = wy - (py - my) / k; this.dirty = true }
  private down = (e: PointerEvent) => { try { this.top.setPointerCapture(e.pointerId) } catch { /* the finger is already gone */ } this.fingers.set(e.pointerId, [e.offsetX, e.offsetY]); if (this.fingers.size === 1) this.moved = false; else { this.moved = true; const [a, b] = [...this.fingers.values()]; this.pinch = Math.hypot(a[0] - b[0], a[1] - b[1]) } }
  private move = (e: PointerEvent) => {
    const f = this.fingers.get(e.pointerId); if (!f) return; const dx = e.offsetX - f[0], dy = e.offsetY - f[1]; if (!this.moved && Math.hypot(dx, dy) < 6) return; this.moved = true; this.to = null; this.fingers.set(e.pointerId, [e.offsetX, e.offsetY]); const n = this.fingers.size; this.x -= dx / this.k / n; this.y -= dy / this.k / n
    if (n === 2) { const [a, b] = [...this.fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (this.pinch) this.zoom(d / this.pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); this.pinch = d } this.dirty = true
  }
  private up = (e: PointerEvent) => {
    if (!this.fingers.delete(e.pointerId)) return; if (this.moved || this.fingers.size || e.type === 'pointercancel') return; const [mx, my] = this.mid(), x = this.x + (e.offsetX - mx) / this.k, y = this.y + (e.offsetY - my) / this.k, c = this.top.getContext('2d')!; c.save(); c.setTransform(1, 0, 0, 1, 0, 0)
    let hit = this.shapes.find(s => x >= s.box[0] && x <= s.box[2] && y >= s.box[1] && y <= s.box[3] && s.name && c.isPointInPath(s.p, x, y)); c.restore(); if (!hit || hit.a * this.k * this.k > 60000) { let best = 16 / this.k; for (const s of this.shapes) { if (!s.name || s.a * this.k * this.k > 900) continue; const d = Math.hypot(s.at[0] - x, s.at[1] - y); if (d < best) { best = d; hit = s } } } this.onTap(hit?.cc ?? '')
  }
  async sync() {
    const k = fon.v.layer; if (!fon.v.info?.on) { this.data = null; this.dirty = true; return } const d = await sim.fonMap(k); if (k !== fon.v.layer) return; this.data = d; this.ver = d.ver; this.pulse = d.pulse; this.sum = d.pulse.reduce((a, x) => a + x[1], 0)
    const T = TEXT[k], v = Object.values(d.o).filter(x => x[0] > 50).map(x => x[1]).sort((a, b) => a - b); this.range = [T.lo ?? 0, T.hi ?? Math.max(1e-6, v[Math.floor(v.length * 0.96)] ?? 1)]; this.dirty = true; this.onLegend(T.f(this.range[0]), T.f(this.range[1]), d.ver)
  }
  private frame = (t: number) => {
    this.raf = requestAnimationFrame(this.frame); if (document.visibilityState !== 'visible' || !this.w) return
    if (this.to) { const g = this.to, f = 0.14; this.k += (g.k - this.k) * f; this.x += (g.x - this.x) * f; this.y += (g.y - this.y) * f; if (Math.abs(g.k - this.k) / g.k < 0.004 && Math.hypot(g.x - this.x, g.y - this.y) * this.k < 0.5) { Object.assign(this, g); this.to = null } this.dirty = true }
    if (this.dirty) { this.dirty = false; this.paint() } else if (t - this.last < 40) return
    this.sparks(t); this.last = t
  }
  private paint() {
    const d = Math.min(2, window.devicePixelRatio || 1), W = this.w, H = this.h, c = this.base.getContext('2d')!; for (const q of [this.base, this.top]) if (q.width !== Math.round(W * d) || q.height !== Math.round(H * d)) { q.width = Math.round(W * d); q.height = Math.round(H * d) }
    const hw = (W - this.pad.l - this.pad.r) / 2 / this.k, hh = (H - this.pad.t - this.pad.b) / 2 / this.k; this.x = hw > 1000 ? 0 : Math.max(-1010 + hw, Math.min(1010 - hw, this.x)); this.y = hh > 507 ? -40 : Math.max(-520 + Math.min(hh, 300), Math.min(470 - Math.min(hh, 300), this.y)); const [mx, my] = this.mid(), k = this.k * d
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#081118'; c.fillRect(0, 0, this.base.width, this.base.height); const X = mx * d - this.x * k, Y = my * d - this.y * k; c.setTransform(k, 0, 0, k, X, Y); c.lineJoin = 'round'; const o = this.data?.o, L = fon.v.layer, [lo, hi] = this.range, x0 = -X / k, y0 = -Y / k, x1 = x0 + this.base.width / k, y1 = y0 + this.base.height / k
    for (const s of this.shapes) { if (s.box[2] < x0 || s.box[0] > x1 || s.box[3] < y0 || s.box[1] > y1) continue; const v = o?.[s.cc]; c.fillStyle = v && v[0] > 0.5 ? mix(L, (v[1] - lo) / (hi - lo)) : '#1a242c'; c.fill(s.p, 'evenodd'); c.lineWidth = Math.min(0.9, 0.8 / this.k); c.strokeStyle = '#081118'; c.stroke(s.p) }
    const m = this.mark && this.shapes.find(s => s.cc === this.mark); if (m) { c.lineWidth = 2 / this.k; c.strokeStyle = '#fff'; c.stroke(m.p) }
    c.setTransform(d, 0, 0, d, 0, 0); c.textAlign = 'center'; c.textBaseline = 'middle'; const used: [number, number, number, number][] = [], T = TEXT[L]
    for (const s of [...this.shapes].sort((a, b) => b.a - a.a)) { if (!s.name) continue; const w = (s.box[2] - s.box[0]) * this.k, v = o?.[s.cc]; if (w < 34 || (s.box[3] - s.box[1]) * this.k < 20) continue; const px = mx + (s.at[0] - this.x) * this.k, py = my + (s.at[1] - this.y) * this.k; if (px < 0 || px > W || py < 0 || py > H) continue; const val = v && v[0] > 0.5 ? T.f(v[1]) : ''; c.font = '600 11.5px "Golos Text Variable",sans-serif'; const nw = c.measureText(s.name).width, full = nw < w * 1.05; if (!full && !val) continue; const bw = Math.max(full ? nw : 0, 30) / 2 + 3, r: [number, number, number, number] = [px - bw, py - 14, px + bw, py + 14]; if (used.some(u => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1])) continue; used.push(r); c.lineWidth = 3; c.strokeStyle = '#081118cc'; if (full) { c.strokeText(s.name, px, py - (val ? 7 : 0)); c.fillStyle = '#e8f1f2'; c.fillText(s.name, px, py - (val ? 7 : 0)) } if (val) { c.font = '700 12px "Golos Text Variable",sans-serif'; c.strokeText(val, px, py + (full ? 7 : 0)); c.fillStyle = '#fff'; c.fillText(val, px, py + (full ? 7 : 0)) } }
  }
  /** Every light is a group of phones that has just been updated or sold in this place. */
  private sparks(t: number) {
    const c = this.top.getContext('2d')!, d = this.top.width / this.w, dt = Math.min(0.2, (t - this.last) / 1000); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.top.width, this.top.height); if (this.sum > 0 && this.data) { this.due += dt * Math.min(26, 2 + Math.log2(1 + this.sum) * 2.6); while (this.due > 1) { this.due--; let x = Math.random() * this.sum, i = 0; while (i < this.pulse.length - 1 && (x -= this.pulse[i][1]) > 0) i++; const l = this.towns.get(this.pulse[i][0]) ?? []; let y = Math.random(), j = 0; while (j < l.length - 1 && (y -= l[j][2]) > 0) j++; if (l[j]) this.dots.push({ x: l[j][0] + (Math.random() - 0.5) * 5, y: l[j][1] + (Math.random() - 0.5) * 4, t, c: '255,255,255' }) } }
    const [mx, my] = this.mid(); this.dots = this.dots.filter(q => t - q.t < 1500); c.setTransform(d, 0, 0, d, 0, 0); for (const q of this.dots) { const a = (t - q.t) / 1500, x = mx + (q.x - this.x) * this.k, y = my + (q.y - this.y) * this.k; c.beginPath(); c.arc(x, y, 1.6 + a * 8, 0, 7); c.strokeStyle = `rgba(${q.c},${0.55 * (1 - a)})`; c.lineWidth = 1.2; c.stroke(); c.beginPath(); c.arc(x, y, 1.8 * (1 - a * 0.6), 0, 7); c.fillStyle = `rgba(${q.c},${1 - a})`; c.fill() }
  }
  info() { return { x: this.x, y: this.y, k: this.k, n: this.shapes.length, dots: this.dots.length, live: !!live.v.s, big: big(this.sum) } }
}
