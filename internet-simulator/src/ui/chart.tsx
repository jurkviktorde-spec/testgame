import { useEffect, useRef } from 'preact/hooks'
import type { Point } from '../sim/metrics'
import { clock, clockSec, dayText } from './words'

export const SERIES = ['#2FA597', '#4F86E8', '#C98500', '#D55181']
export interface Line { name: string; color?: string; p: Point[] }
export interface Mark { a: number; b: number; m: boolean; n: string }
interface P { lines: Line[]; from: number; to: number; f: (v: number) => string; h?: number; min?: number; max?: number; marks?: Mark[]; guide?: { v: number; name: string }; min0?: number; onWindow?: (from: number, to: number) => void; label: string; live?: boolean; rel?: boolean /* the time is counted from the beginning, not by the clock */ }
const nice = (v: number) => { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)), k = v / p; return (k <= 1 ? 1 : k <= 1.5 ? 1.5 : k <= 2 ? 2 : k <= 3 ? 3 : k <= 5 ? 5 : k <= 7.5 ? 7.5 : 10) * p }
/** Many objects of one company switched off together are one stripe, not fifty on top of each other. */
function merged(l: Mark[]): Mark[] { const out: Mark[] = []; for (const kind of [false, true]) { let cur: Mark | null = null; for (const m of l.filter(x => x.m === kind).sort((a, b) => a.a - b.a)) { const end = m.b || Infinity; if (cur && m.a <= (cur.b || Infinity)) cur.b = end === Infinity || !cur.b ? 0 : Math.max(cur.b, end); else out.push((cur = { ...m })) } } return out }
const later = (t: number) => (t < 36e5 ? `${Math.round(t / 6e4)} мин` : t < 1728e5 ? `${(t / 36e5).toFixed(t % 36e5 ? 1 : 0).replace('.', ',')} ч` : `${(t / 864e5).toFixed(t % 864e5 ? 1 : 0).replace('.', ',')} дн.`)
const FONT = '500 11px "Golos Text Variable",sans-serif'
/** Line chart for fingers: drag moves along the time, two fingers zoom, a touch shows exact values. */
export function Chart(props: P) {
  const cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null), P = useRef(props); P.current = props
  const st = useRef({ from: 0, to: 0, lo: 0, hi: 0, ready: false, raf: 0, born: 0, touch: null as number | null, drag: false })
  const target = () => { const q = P.current; let lo = Infinity, hi = -Infinity; for (const l of q.lines) for (const p of l.p) if (p.t >= q.from && p.t <= q.to) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v) } if (q.guide) { hi = Math.max(hi, q.guide.v); lo = Math.min(lo, q.guide.v) } if (hi < lo) { lo = 0; hi = 1 } const top = q.max ?? nice(hi * 1.06), bot = q.min ?? (q.min0 !== undefined ? Math.max(0, Math.min(q.min0, lo - (1 - lo) * 0.1)) : 0); return { from: q.from, to: q.to, lo: Math.max(q.min ?? -Infinity, bot), hi: Math.max(top, hi) === bot ? bot + 1 : Math.max(top, hi) } }
  const draw = () => {
    const c = cv.current, q = P.current, s = st.current; if (!c) return; const W = c.clientWidth, H = c.clientHeight; if (!W) return; const d = Math.min(3, window.devicePixelRatio || 1); if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d) }
    const x = c.getContext('2d')!; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H); const T = 8, B = H - 20, L = 2, R = W - 2, X = (t: number) => L + ((t - s.from) / (s.to - s.from)) * (R - L), Y = (v: number) => B - ((v - s.lo) / (s.hi - s.lo)) * (B - T); x.font = FONT; x.textBaseline = 'middle'
    for (const m of merged(q.marks ?? [])) { const a = Math.max(L, X(m.a)), b = Math.min(R, X(m.b || s.to)); if (b < L || a > R) continue; x.fillStyle = m.m ? 'rgba(161,140,255,.2)' : 'rgba(255,92,82,.17)'; x.fillRect(a, T, Math.max(2, b - a), B - T); x.fillStyle = m.m ? '#A18CFF' : '#FF5C52'; x.fillRect(a, B - 2, Math.max(2, b - a), 2) }
    x.lineWidth = 1; for (let i = 0; i <= 2; i++) { const v = s.lo + ((s.hi - s.lo) * i) / 2, y = Y(v); x.strokeStyle = 'rgba(157,176,181,.14)'; x.beginPath(); x.moveTo(L, Math.round(y) + 0.5); x.lineTo(R, Math.round(y) + 0.5); x.stroke() }
    const span = s.to - s.from, step = [5e3, 15e3, 30e3, 6e4, 12e4, 3e5, 6e5, 9e5, 18e5, 36e5, 72e5, 108e5, 216e5, 432e5, 864e5, 1728e5, 4320e5, 6048e5, 12096e5, 2592e6, 7776e6, 15552e6].find(k => span / k <= Math.max(2, W / 90)) ?? 31536e6, off = q.rel ? 0 : new Date(s.to).getTimezoneOffset() * 60000
    x.fillStyle = '#8DA2A8'; x.textAlign = 'center'; for (let t = Math.ceil((s.from - off) / step) * step + off; t <= s.to; t += step) { const px = X(t); if (px < 20 || px > W - 20) continue; x.fillText(q.rel ? later(t) : step >= 864e5 ? dayText(t) : step < 6e4 ? clockSec(t) : clock(t), px, H - 7) }
    const k = Math.min(1, (performance.now() - s.born) / 700), reveal = 1 - (1 - k) ** 3; x.save(); x.beginPath(); x.rect(0, 0, L + (R - L) * reveal, H); x.clip()
    if (q.guide) { const y = Y(q.guide.v); x.setLineDash([3, 4]); x.strokeStyle = 'rgba(232,241,242,.45)'; x.beginPath(); x.moveTo(L, y); x.lineTo(R, y); x.stroke(); x.setLineDash([]) }
    q.lines.forEach((l, i) => {
      const col = l.color ?? SERIES[i % 4], p = l.p; if (!p.length) return; x.beginPath(); let last = 0, open = false; const gap = p.length > 3 ? Math.max(span / 40, ((p[p.length - 1].t - p[0].t) / p.length) * 4) : Infinity, segs: [number, number][] = []; let a = 0
      p.forEach((o, n) => { const px = X(o.t), py = Y(o.v); if (!open || o.t - last > gap) { if (open) segs.push([a, X(last)]); x.moveTo(px, py); a = px; open = true } else x.lineTo(px, py); last = o.t; if (n === p.length - 1) segs.push([a, px]) })
      x.strokeStyle = col; x.lineWidth = 2; x.lineJoin = 'round'; x.lineCap = 'round'; x.stroke()
      if (q.lines.length === 1 && segs.length === 1) { x.lineTo(segs[0][1], B); x.lineTo(segs[0][0], B); x.closePath(); const g = x.createLinearGradient(0, T, 0, B); g.addColorStop(0, col + '40'); g.addColorStop(1, col + '05'); x.fillStyle = g; x.fill() }
      const e = p[p.length - 1]; if (q.live && e.t <= s.to + 1) { x.beginPath(); x.arc(Math.min(R - 4, X(e.t)), Y(e.v), 4, 0, 7); x.fillStyle = col; x.fill(); x.strokeStyle = '#121A21'; x.lineWidth = 2; x.stroke() }
    }); x.restore()
    x.textAlign = 'left'; x.fillStyle = '#8DA2A8'; for (const i of [0, 1, 2]) { const v = s.lo + ((s.hi - s.lo) * i) / 2, t = q.f(v), y = Math.max(T + 6, Y(v) - 8); x.fillStyle = 'rgba(18,26,33,.72)'; x.fillRect(L, y - 7, x.measureText(t).width + 5, 14); x.fillStyle = '#A9BBC0'; x.fillText(t, L + 2, y) }
    if (q.guide) { x.textAlign = 'right'; x.fillStyle = '#C6D3D6'; const y = Y(q.guide.v); x.fillText(q.guide.name, R - 3, y - 8 < T + 4 ? y + 9 : y - 8) }
    const tp = tip.current!; if (s.touch !== null) {
      const t = s.from + ((s.touch - L) / (R - L)) * span; x.strokeStyle = 'rgba(232,241,242,.6)'; x.lineWidth = 1; x.beginPath(); x.moveTo(s.touch, T); x.lineTo(s.touch, B); x.stroke(); const rows: string[] = []; let when = t
      q.lines.forEach((l, i) => { if (!l.p.length) return; let o = l.p[0]; for (const p of l.p) if (Math.abs(p.t - t) < Math.abs(o.t - t)) o = p; when = o.t; const col = l.color ?? SERIES[i % 4]; x.beginPath(); x.arc(X(o.t), Y(o.v), 4.5, 0, 7); x.fillStyle = col; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.stroke(); rows.push(`<span><i style="background:${col}"></i>${q.lines.length > 1 ? esc(l.name) + ' ' : ''}<b>${q.f(o.v)}</b></span>`) })
      const m = (q.marks ?? []).find(m => when >= m.a && when <= (m.b || Infinity)); tp.innerHTML = `<time>${q.rel ? `через ${later(when)}` : `${dayText(when)}, ${span < 36e5 ? clockSec(when) : clock(when)}`}</time>${rows.join('')}${m ? `<em>${esc(m.n)}</em>` : ''}`; tp.style.opacity = '1'; const w = tp.offsetWidth; tp.style.transform = `translate(${Math.max(0, Math.min(W - w, s.touch < W / 2 ? s.touch + 10 : s.touch - w - 10))}px,0)`
    } else tp.style.opacity = '0'
    c.dataset.last = q.lines.map(l => l.p.at(-1)?.v ?? '').join(',')
  }
  const kick = () => { const s = st.current; cancelAnimationFrame(s.raf); let prev = performance.now(); const go = (now: number) => { const t = target(), k = s.drag ? 1 : 1 - Math.exp(-(now - prev) / 130); prev = now; if (!s.ready) { Object.assign(s, t); s.ready = true; s.born = now } else for (const n of ['from', 'to', 'lo', 'hi'] as const) s[n] += (t[n] - s[n]) * k; draw(); const near = Math.abs(t.to - s.to) < (t.to - t.from) / 2000 && Math.abs(t.from - s.from) < (t.to - t.from) / 2000 && Math.abs(t.hi - s.hi) < (t.hi - t.lo) / 500 && Math.abs(t.lo - s.lo) < (t.hi - t.lo) / 500; if (!near || now - s.born < 750) s.raf = requestAnimationFrame(go); else { Object.assign(s, t); draw() } }; s.raf = requestAnimationFrame(go) }
  useEffect(() => { kick(); return () => cancelAnimationFrame(st.current.raf) }, [props.lines, props.from, props.to, props.marks, props.guide?.v])
  useEffect(() => {
    const c = cv.current!, s = st.current, ro = new ResizeObserver(() => draw()); ro.observe(c); const pt = new Map<number, number>(); let x0 = 0, moved = false, base = [0, 0, 0] as number[], pinch = 0
    const px = (e: PointerEvent) => e.clientX - c.getBoundingClientRect().left, snap = () => { base = [P.current.from, P.current.to, 0] }
    const down = (e: PointerEvent) => { pt.set(e.pointerId, px(e)); moved = false; x0 = px(e); snap(); pinch = 0; if (pt.size === 2) { const [a, b] = [...pt.values()]; pinch = Math.max(12, Math.abs(a - b)); base[2] = (a + b) / 2; moved = true; s.touch = null } }
    const move = (e: PointerEvent) => {
      if (!pt.has(e.pointerId)) return; const x = px(e); pt.set(e.pointerId, x); const on = P.current.onWindow, W = c.clientWidth
      if (pt.size === 2 && on) { const [a, b] = [...pt.values()], k = pinch / Math.max(12, Math.abs(a - b)), span = base[1] - base[0], mid = base[0] + (base[2] / W) * span, ns = Math.max(60000, span * k); s.drag = true; on(mid - (base[2] / W) * ns, mid + (1 - base[2] / W) * ns); return }
      if (Math.abs(x - x0) > 6) { if (!moved) { try { c.setPointerCapture(e.pointerId) } catch { /* the finger is already gone */ } } moved = true } if (!moved) return
      if (on) { s.drag = true; s.touch = null; const d = ((x0 - x) / W) * (base[1] - base[0]); on(base[0] + d, base[1] + d) } else { s.touch = Math.max(2, Math.min(W - 2, x)); draw() }
    }
    const up = (e: PointerEvent) => { if (!pt.delete(e.pointerId)) return; s.drag = false; if (!moved && e.type === 'pointerup') { const x = px(e); s.touch = s.touch !== null && Math.abs(s.touch - x) < 14 ? null : x; draw() } else if (!P.current.onWindow) { s.touch = null; draw() } if (pt.size) { x0 = [...pt.values()][0]; snap() } }
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up)
    return () => { ro.disconnect(); c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up) }
  }, [])
  return <div class="chart" ref={box}><canvas ref={cv} style={{ height: (props.h ?? 130) + 'px' }} role="img" aria-label={props.label} /><div class="tip" ref={tip} />{props.lines.length > 1 && <div class="legend">{props.lines.map((l, i) => <span key={l.name}><i style={{ background: l.color ?? SERIES[i % 4] }} />{l.name}</span>)}</div>}</div>
}
const esc = (s: string) => s.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]!)
/** A small line without axes. */
export function Spark({ v, color = '#57D3C3', h = 34 }: { v: number[]; color?: string; h?: number }) { if (v.length < 2) return <svg class="spark" height={h} />; const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1; return <svg class="spark" height={h} viewBox={`0 0 100 ${h}`} preserveAspectRatio="none" aria-hidden="true"><polyline points={v.map((y, i) => `${((i / (v.length - 1)) * 100).toFixed(1)},${(h - 3 - ((y - lo) / r) * (h - 6)).toFixed(1)}`).join(' ')} fill="none" stroke={color} stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" /></svg> }
