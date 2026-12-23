import * as THREE from 'three'
import { sunPosition } from '../sim/geo'
import { forecast, lossAt } from '../sim/repair'
import { CONSTELLATIONS } from '../sim/sats'
import type { Incident, Job } from '../sim/types'
import type { World } from '../sim/world'
import type { Slow, Snap } from '../worker/host'
import { buildLevel, LEVELS, type Mark } from './clusters'
import * as S from './shaders'
import { hash01 } from '../sim/rng'

export type LayerId = 'none' | 'users' | 'latency' | 'outages' | 'uptime' | 'load'
export type Quality = 'auto' | 'low' | 'mid' | 'high'
export type Pick = { kind: 'node' | 'cable' | 'incident' | 'job'; id: string } | { kind: 'cluster'; nodes: string[]; name: string; lat: number; lon: number } | { kind: 'country'; id: string; lat: number; lon: number } | { kind: 'sea'; lat: number; lon: number }
const LAYER: Record<LayerId, [number, number]> = { none: [0, 0], users: [1, 0], latency: [2, 0], outages: [3, 0], uptime: [4, 5], load: [5, 6] }
const RAD = Math.PI / 180, FOV = 34, MIN_D = 1.055, MAX_D = 6.2
export const at = (lat: number, lon: number, r = 1, v = new THREE.Vector3()) => { const c = Math.cos(lat * RAD); return v.set(r * c * Math.cos(lon * RAD), r * Math.sin(lat * RAD), -r * c * Math.sin(lon * RAD)) }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
export interface Battle { attacks: { id: string; lat: number; lon: number; mal: number; over: boolean; shield: boolean; cut: boolean; inf: { id: string; p: readonly number[] }[] }[]; shields: number[][] }
const col = (c: number[]) => new THREE.Vector3(c[0], c[1], c[2])

interface Zone { group: THREE.Group; ring: THREE.Mesh; zone: THREE.Mesh; crew: THREE.Mesh | null; trail: THREE.Line | null; path: { v: THREE.Vector3[]; d: number[] } | null; mat: THREE.ShaderMaterial; zm: THREE.ShaderMaterial; work: THREE.Mesh | null }

export class Globe {
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(FOV, 1, 0.01, 60)
  private earth!: THREE.Mesh; private em!: THREE.ShaderMaterial; private clouds!: THREE.Mesh; private cm!: THREE.ShaderMaterial; private air!: THREE.Mesh; private borders?: THREE.LineSegments
  private cables?: THREE.Mesh; private cabM!: THREE.ShaderMaterial; private segTex!: THREE.DataTexture; private segData!: Uint8Array; private segs: { cable: number; seg: number; km: number }[] = []
  private pts?: THREE.Points; private nodeM!: THREE.ShaderMaterial; private marks: Mark[] = []; private level = -1
  private sats!: THREE.Points; private satM!: THREE.ShaderMaterial; private cTex: THREE.DataTexture; private cData = new Uint8Array(256 * 4)
  private stars!: THREE.Points; private sun = new THREE.Vector3(1, 0, 0); private zones = new Map<string, Zone>(); private sites = new Map<string, THREE.Object3D>(); private bursts: { m: THREE.Mesh; t0: number }[] = []
  private preview: THREE.Line | null = null; private pins: THREE.Object3D[] = []
  // camera
  lat = 25; lon = 10; dist = 3.6; private vLat = 0; private vLon = 0; private fly: { a: [number, number, number]; b: [number, number, number]; t0: number; ms: number; lift: number } | null = null
  private pad = { l: 0, r: 0, t: 0, b: 0 }; private padNow = { l: 0, r: 0, t: 0, b: 0 }; private touched = 0
  private W = 1; private H = 1; private dpr = 1; private quality: Quality = 'auto'; private autoDpr = 2; private frames: number[] = []; private last = 0; private paused = false; private raf = 0
  private snap: Snap | null = null; private snapAt = 0; private slow: Slow | null = null; private w: World; private up: { nodes: Float32Array; cables: Float32Array; countries: Float32Array } | null = null
  layer: LayerId = 'none'; show = { cables: true, sats: false, clouds: true, nodes: true }; spin = true; private types: Set<string> | null = null; private provider = ''
  private selected = ''; private multi = new Set<string>(); private idMap: Uint8Array | null = null; private idW = 0; private idH = 0; private labels: HTMLElement[] = []; private labelAt = 0; private labelSet: { el: HTMLElement; v: THREE.Vector3; dy: number }[] = []
  onTap: (p: Pick) => void = () => {}; onMove: () => void = () => {}; fps = 60; ready: Promise<void>
  constructor(private canvas: HTMLCanvasElement, private host: HTMLElement, w: World) {
    this.w = w; this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false }); this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.setClearColor(0x05080b, 1)
    this.cTex = new THREE.DataTexture(this.cData, 256, 1); this.cTex.needsUpdate = true
    this.ready = this.load(); this.input(); this.resize(); new ResizeObserver(() => this.resize()).observe(canvas.parentElement!)
    const loop = (t: number) => { this.raf = requestAnimationFrame(loop); if (!this.paused) this.frame(t) }; this.raf = requestAnimationFrame(loop)
  }
  private tex(name: string, near = false) {
    return new Promise<THREE.Texture>((ok, no) => new THREE.TextureLoader().load(`./assets/${name}`, t => { t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; if (near) { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false } else t.anisotropy = 4; ok(t) }, undefined, no))
  }
  private async load() {
    const [day, night, topo, id, pop, cloud] = await Promise.all([this.tex('earth-day.webp'), this.tex('earth-night.webp'), this.tex('topology.webp'), this.tex('country-id.png', true), this.tex('population.png'), this.tex('clouds.webp')])
    const img = id.image as HTMLImageElement, c = document.createElement('canvas'); c.width = this.idW = img.width; c.height = this.idH = img.height; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0); const px = x.getImageData(0, 0, c.width, c.height).data; this.idMap = new Uint8Array(c.width * c.height); for (let i = 0; i < this.idMap.length; i++) this.idMap[i] = px[i * 4]
    const sun = { value: this.sun }, time = { value: 0 }
    this.em = new THREE.ShaderMaterial({ vertexShader: S.earthV, fragmentShader: S.earthF, uniforms: { uDay: { value: day }, uNight: { value: night }, uTopo: { value: topo }, uId: { value: id }, uPop: { value: pop }, uCloud: { value: cloud }, uC: { value: this.cTex }, uSun: sun, uLayer: { value: 0 }, uDetail: { value: 1 }, uCloudShift: { value: 0 }, uTime: time, uSel: { value: -1 } } })
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(1, 144, 72), this.em); this.scene.add(this.earth)
    this.cm = new THREE.ShaderMaterial({ vertexShader: S.earthV, fragmentShader: S.cloudF, transparent: true, depthWrite: false, uniforms: { uMap: { value: cloud }, uSun: sun, uShift: { value: 0 }, uAlpha: { value: 0.8 } } }); this.clouds = new THREE.Mesh(new THREE.SphereGeometry(1.0065, 96, 48), this.cm); this.clouds.renderOrder = 1; this.scene.add(this.clouds)
    this.air = new THREE.Mesh(new THREE.SphereGeometry(1.13, 72, 36), new THREE.ShaderMaterial({ vertexShader: S.airV, fragmentShader: S.airF, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, uniforms: { uSun: sun } })); this.air.renderOrder = 0; this.scene.add(this.air)
    const st = new Float32Array(1400 * 3), sz = new Float32Array(1400); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 1400; i++) { const z = rnd() * 2 - 1, a = rnd() * 6.283, q = Math.sqrt(1 - z * z); st.set([q * Math.cos(a) * 40, z * 40, q * Math.sin(a) * 40], i * 3); sz[i] = rnd() ** 3 }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(st, 3)); sg.setAttribute('aS', new THREE.BufferAttribute(sz, 1)); this.stars = new THREE.Points(sg, new THREE.ShaderMaterial({ vertexShader: S.starV, fragmentShader: S.starF, transparent: true, depthWrite: false, uniforms: { uPx: { value: 1 } } })); this.stars.renderOrder = -1; this.scene.add(this.stars)
    this.nodeM = new THREE.ShaderMaterial({ vertexShader: S.nodeV, fragmentShader: S.nodeF, transparent: true, depthWrite: false, depthTest: false, uniforms: { uPx: { value: 1 }, uTime: time, uLayer: { value: 0 }, uDigits: { value: digits() } } })
    this.cabM = new THREE.ShaderMaterial({ vertexShader: S.cableV, fragmentShader: S.cableF, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uS: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uW: { value: 1.6 }, uCount: { value: 1 }, uTime: time, uLayer: { value: 0 }, uZoom: { value: 1 }, uDim: { value: 1 }, uSpeed: { value: 1 } } })
    this.warM = new THREE.ShaderMaterial({ vertexShader: S.warV, fragmentShader: S.warF, transparent: true, depthWrite: false, depthTest: false, uniforms: { uTime: time, uPx: { value: 1 } } })
    this.makeSats(time); void this.loadBorders(); this.setWorld(this.w); this.setLayer(this.layer); this.applyQuality()
  }
  private async loadBorders() {
    const b = new Int16Array(await (await fetch('./assets/borders.bin')).arrayBuffer()), v: number[] = [], a = new THREE.Vector3(); let i = 0
    while (i < b.length) { const n = b[i++]; for (let k = 0; k < n; k++) { const lon = b[i++] / 90, lat = b[i++] / 90; at(lat, lon, 1.0011, a); if (k) { v.push(a.x, a.y, a.z) } if (k < n - 1) v.push(a.x, a.y, a.z) } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); this.borders = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x8fc4c8, transparent: true, opacity: 0.2, depthWrite: false })); this.borders.renderOrder = 2; this.scene.add(this.borders)
  }
  private makeSats(time: { value: number }) {
    const orb: number[] = [], info: number[] = []
    const add = (alt: number, inc: number, planes: number, per: number, k: number) => { const r = 1.035 + 0.62 * (Math.log(1 + alt / 900) / Math.log(1 + 24000 / 900)), v = 0.02 * (6771 / (6371 + alt)) ** 1.5; for (let p = 0; p < planes; p++) for (let s = 0; s < per; s++) { orb.push(r, inc * RAD, (p / planes) * 6.283, (s / per) * 6.283 + p * 0.21); info.push(k, v) } }
    CONSTELLATIONS.forEach((c, k) => add(c.alt, c.inc, c.planes, c.per, k)); this.slow?.custom.sats.forEach((s, i) => add(480 + i * 25, 62 + i * 9, 6, Math.ceil(s.n / 6), 8 + Math.min(3, i)))
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(info.length / 2 * 3), 3)); g.setAttribute('aOrb', new THREE.Float32BufferAttribute(orb, 4)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9)
    if (this.sats) { this.sats.geometry.dispose(); this.sats.geometry = g; return }
    this.satM = new THREE.ShaderMaterial({ vertexShader: S.satV, fragmentShader: S.satF, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uTime: time, uPx: { value: 1 }, uOn: { value: new Array(12).fill(1) } } }); this.sats = new THREE.Points(g, this.satM); this.sats.frustumCulled = false; this.sats.renderOrder = 6; this.sats.visible = this.show.sats; this.scene.add(this.sats)
  }
  // ------------------------------------------------------------------ world and live data
  setWorld(w: World) {
    this.w = w; if (!this.cabM) return
    const pos: number[] = [], dir: number[] = [], side: number[] = [], seg: number[] = [], idx: number[] = []; this.segs = []
    w.cables.forEach((c, ci) => c.segs.forEach((s, si) => {
      const n = s.p.length / 2, v = Array.from({ length: n }, (_, i) => at(s.p[i * 2] / 100, s.p[i * 2 + 1] / 100, 1.0016)); let d = 0; const no = this.segs.length
      for (let i = 0; i < n; i++) { if (i) d += v[i].distanceTo(v[i - 1]) * 6371; const t = v[Math.min(n - 1, i + 1)].clone().sub(v[Math.max(0, i - 1)]).normalize(); for (const q of [-1, 1]) { pos.push(v[i].x, v[i].y, v[i].z); dir.push(t.x, t.y, t.z); side.push(q, d); seg.push(no) } if (i) { const b = pos.length / 3; idx.push(b - 4, b - 3, b - 2, b - 3, b - 1, b - 2) } }
      this.segs.push({ cable: ci, seg: si, km: d })
    }))
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 2)); g.setAttribute('aSeg', new THREE.Float32BufferAttribute(seg, 1)); g.setIndex(idx)
    if (this.cables) { this.cables.geometry.dispose(); this.cables.geometry = g } else { this.cables = new THREE.Mesh(g, this.cabM); this.cables.frustumCulled = false; this.cables.renderOrder = 3; this.scene.add(this.cables) }
    const n = Math.max(1, this.segs.length); this.segData = new Uint8Array(n * 2 * 4); this.segTex?.dispose(); this.segTex = new THREE.DataTexture(this.segData, n, 2); this.segTex.needsUpdate = true; this.cabM.uniforms.uS.value = this.segTex; this.cabM.uniforms.uCount.value = n
    this.level = -1; this.makeSats(this.em.uniforms.uTime as { value: number }); this.paint()
  }
  setUptime(u: Globe['up']) { this.up = u; this.paint() }
  update(s: Snap, slow: Slow) { const first = !this.snap, changed = slow !== this.slow; this.snap = s; this.snapAt = performance.now(); this.slow = slow; if (changed || first) this.syncZones(); this.paint() }
  now() { const s = this.snap; return s ? s.time + Math.min(1000, performance.now() - this.snapAt) : Date.now() }
  /** Moves the latest values into the textures and buffers. */
  private paint() {
    const s = this.snap; if (!s || !this.em || !this.segData) return
    const D = this.segData, n = this.segs.length, slow = this.slow
    const broken = new Map<string, number>(); for (const i of slow?.incidents ?? []) if (i.seg >= 0) broken.set(`${i.target}|${i.seg}`, this.breakAt(i))
    for (let k = 0; k < n && k < s.segLoad.length; k++) { const g = this.segs[k], c = this.w.cables[g.cable], o = k * 4, x = (n + k) * 4; D[o] = clamp(s.segLoad[k], 0, 1) * 255; D[o + 1] = [0, 64, 128, 191][s.segDown[k]]; D[o + 2] = (c.year + g.seg) % 2 ? 255 : 0; D[o + 3] = this.up ? this.up.cables[g.cable] * 255 : 255; D[x] = (broken.get(`${c.id}|${g.seg}`) ?? 0.5) * 255; D[x + 1] = c.id === this.selected || this.multi.has(c.id) ? 255 : 0; D[x + 2] = clamp(g.km / 20000, 0, 1) * 255; D[x + 3] = 255 }
    this.segTex.needsUpdate = true
    for (let c = 0; c < s.off.length; c++) { const o = (c + 1) * 4; this.cData[o] = clamp(s.off[c], 0, 1) * 255; this.cData[o + 1] = clamp(this.layer === 'users' ? s.users[c] / 0.62 : this.layer === 'latency' ? s.latencyBy[c] / 260 : this.layer === 'uptime' ? ((this.up?.countries[c] ?? 1) - 0.97) / 0.03 : s.loadBy[c], 0, 1) * 255; this.cData[o + 3] = 255 } this.cTex.needsUpdate = true
    if (this.satM) CONSTELLATIONS.forEach((c, k) => { const q = slow?.offs[c.id]; (this.satM.uniforms.uOn.value as number[])[k] = q ? (q.up ? 0.5 : 0.08) : c.id === this.selected ? 1.6 : 1 })
    this.paintNodes()
  }
  private paintNodes() {
    const s = this.snap; if (!s || !this.pts) return; const a = this.pts.geometry.getAttribute('aState') as THREE.BufferAttribute, d = a.array as Float32Array
    this.marks.forEach((m, i) => { let st = 0, l = 0, q = 0, sel = 0, u = 1, off = 0; for (const k of m.nodes) { const x = s.nodeState[k] ?? 0, wt = this.w.nodes[k].srv ** 0.5; if (x === 1) st = 1; if (x === 2) off++; else if (x && st !== 1) st = st || x; l += (s.nodeLoad[k] ?? 0) * wt; q += wt; const id = this.w.nodes[k].id; if (id === this.selected || this.multi.has(id)) sel = 1; if (this.up) u = Math.min(u, this.up.nodes[k] ?? 1) } if (off && st !== 1 && off * 2 >= m.nodes.length) st = 2; d[i * 4] = st; d[i * 4 + 1] = q ? l / q : 0; d[i * 4 + 2] = sel; d[i * 4 + 3] = u }); a.needsUpdate = true
  }
  private setLevel(k: number) {
    this.level = k; const t = this.types, p = this.provider, w = this.w; this.marks = this.show.nodes ? buildLevel(w, k, i => { const n = w.nodes[i]; return (!t || t.has(n.t)) && (!p || n.p === p) && (k < 3 || n.t !== 'land' || !!t) }) : []
    const n = this.marks.length, pos = new Float32Array(n * 3), v = new THREE.Vector3(); this.marks.forEach((m, i) => { at(m.lat, m.lon, 1.0024, v); pos.set([v.x, v.y, v.z], i * 3) })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSize', new THREE.Float32BufferAttribute(this.marks.map(m => m.size * 1.75), 1)); g.setAttribute('aType', new THREE.Float32BufferAttribute(this.marks.map(m => m.type), 1)); g.setAttribute('aCount', new THREE.Float32BufferAttribute(this.marks.map(m => m.nodes.length), 1)); g.setAttribute('aState', new THREE.BufferAttribute(new Float32Array(n * 4), 4))
    if (this.pts) { this.pts.geometry.dispose(); this.pts.geometry = g } else { this.pts = new THREE.Points(g, this.nodeM); this.pts.frustumCulled = false; this.pts.renderOrder = 5; this.scene.add(this.pts) } this.paintNodes()
  }
  setLayer(l: LayerId) { this.layer = l; if (!this.em) return; const [e, o] = LAYER[l]; this.em.uniforms.uLayer.value = e; this.nodeM.uniforms.uLayer.value = o; this.cabM.uniforms.uLayer.value = o; this.paint() }
  setShow(k: Partial<Globe['show']>) { Object.assign(this.show, k); if (this.cables) this.cables.visible = this.show.cables; if (this.sats) this.sats.visible = this.show.sats; if (k.nodes !== undefined) this.level = -1; this.applyQuality() }
  setFilter(types: string[] | null, provider = '') { this.types = types?.length ? new Set(types) : null; this.provider = provider; this.level = -1 }
  select(id: string) { this.selected = id; if (this.em) this.em.uniforms.uSel.value = id.startsWith('c:') ? this.w.data.countries.findIndex(c => 'c:' + c.cc === id) + 1 : -1; this.paint() }
  setMulti(ids: string[]) { this.multi = new Set(ids); this.paint() }
  // ------------------------------------------------------------------ incidents, crews, building sites
  /** Streams of hostile requests, infected objects and shields. The streams start in random places all over the world, never in one country. */
  setBattle(b: Battle) {
    const key = JSON.stringify([b.attacks.map(a => [a.id, Math.round(a.mal * 8), a.shield, a.cut, a.over, a.inf.map(x => x.id)]), b.shields.length, b.shields.at(-1)]); if (key === this.warKey || !this.warM) return; this.warKey = key
    const arcs: number[] = [], arcT: number[] = [], arc = (la: number, lo: number, lb: number, mb: number) => { const a = at(la, lo), b = at(lb, mb), w = a.angleTo(b), s = Math.max(1e-4, Math.sin(w)); let prev: THREE.Vector3 | null = null; for (let j = 0; j <= 40; j++) { const t = j / 40, p = a.clone().multiplyScalar(Math.sin((1 - t) * w) / s).addScaledVector(b, Math.sin(t * w) / s).multiplyScalar(1.004 + w * 0.16 * Math.sin(Math.PI * t)); if (prev) { arcs.push(prev.x, prev.y, prev.z, p.x, p.y, p.z); arcT.push(t - 1 / 40, t) } prev = p } }
    const from: number[] = [], to: number[] = [], info: number[] = [], v = new THREE.Vector3(), w = new THREE.Vector3(), add = (la: number, lo: number, lb: number, mb: number, kind: number, ph: number, k: number, s: number) => { at(la, lo, 1, v); at(lb, mb, kind ? 1.004 : 1, w); from.push(v.x, v.y, v.z); to.push(w.x, w.y, w.z); info.push(kind, ph, k, s) }
    for (const s of b.shields) add(s[0], s[1], s[0], s[1], 2, 0, 0, 0)
    for (const a of b.attacks) {
      const rnd = (n: number) => hash01(`${a.id}:${n}`), many = a.over ? 0 : Math.round(clamp(a.mal, 0, 1) * 12) + 7
      for (let q = 0; q < many; q++) { const la = Math.asin(rnd(q) * 1.8 - 0.9) / RAD, lo = rnd(q + 200) * 360 - 180, n = 9 + Math.round(a.mal * 15); arc(la, lo, a.lat, a.lon); for (let j = 0; j < n; j++) add(la, lo, a.lat, a.lon, 0, (j + rnd(q + 50)) / n + rnd(q * 31 + j) * 0.05, clamp(a.mal, 0, 1), rnd(q + 90)) }
      for (const x of a.inf) { add(x.p[0], x.p[1], x.p[0], x.p[1], 1, 0, 1, 0); if (!a.over) arc(a.lat, a.lon, x.p[0], x.p[1]); if (!a.over) for (let j = 0; j < 7; j++) add(a.lat, a.lon, x.p[0], x.p[1], 0, j / 7, 1, 0.4) }
      if (a.shield || a.cut) add(a.lat, a.lon, a.lat, a.lon, 2, 0, 1, 0)
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(from, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(to, 3)); g.setAttribute('aI', new THREE.Float32BufferAttribute(info, 4))
    if (this.war) { this.war.geometry.dispose(); this.war.geometry = g } else { this.war = new THREE.Points(g, this.warM); this.war.frustumCulled = false; this.war.renderOrder = 8; this.scene.add(this.war) } this.war.visible = info.length > 0
    const l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.Float32BufferAttribute(arcs, 3)); l.setAttribute('aT', new THREE.Float32BufferAttribute(arcT, 1))
    if (this.arcs) { this.arcs.geometry.dispose(); this.arcs.geometry = l } else { this.arcs = new THREE.LineSegments(l, new THREE.ShaderMaterial({ vertexShader: S.arcV, fragmentShader: S.arcF, transparent: true, depthWrite: false, depthTest: false, uniforms: { uTime: this.warM.uniforms.uTime } })); this.arcs.frustumCulled = false; this.arcs.renderOrder = 7; this.scene.add(this.arcs) } this.arcs.visible = arcs.length > 0
  }
  private war?: THREE.Points; private arcs?: THREE.LineSegments; private warM?: THREE.ShaderMaterial; private warKey = ''
  private breakAt(i: Incident): number { const c = this.w.cable(i.target); if (!c) return 0.5; const p = c.segs[Math.max(0, i.seg)].p, n = p.length / 2; let d = 0, best = 0, bd = 1e9, prev = at(p[0] / 100, p[1] / 100); const q = at(i.lat, i.lon); for (let k = 0; k < n; k++) { const v = at(p[k * 2] / 100, p[k * 2 + 1] / 100); d += v.distanceTo(prev); prev = v; const x = v.distanceTo(q); if (x < bd) { bd = x; best = d } } return d ? best / d : 0.5 }
  private flat(size: number, mat: THREE.Material, lat: number, lon: number, h = 1.003) { const m = new THREE.Mesh(PLANE, mat); at(lat, lon, h, m.position); m.lookAt(m.position.clone().multiplyScalar(2)); m.scale.setScalar(size); return m }
  private syncZones() {
    const list = this.slow?.incidents ?? [], ids = new Set(list.map(zoneKey)), time = this.em?.uniforms.uTime; if (!time) return
    for (const [id, z] of this.zones) if (!ids.has(id)) { this.scene.remove(z.group); z.trail?.geometry.dispose(); this.zones.delete(id) }
    for (const i of list) {
      let z = this.zones.get(zoneKey(i))
      if (!z) {
        const mat = new THREE.ShaderMaterial({ vertexShader: S.markV, fragmentShader: S.markF, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uTime: time, uKind: { value: 0 }, uK: { value: 1 }, uSeed: { value: Math.random() * 9 }, uCol: { value: col(S.BAD) } } })
        const zm = new THREE.ShaderMaterial({ vertexShader: S.markV, fragmentShader: S.zoneF, transparent: true, depthWrite: false, depthTest: false, uniforms: { uCol: { value: col(S.BAD) }, uK: { value: 0 }, uTime: time } })
        const group = new THREE.Group(), ring = this.flat(0.1, mat, i.lat, i.lon, 1.004), zone = this.flat(zoneRadius(i), zm, i.lat, i.lon, 1.003); ring.renderOrder = 7; zone.renderOrder = 4; group.add(zone, ring); this.scene.add(group); z = { group, ring, zone, crew: null, trail: null, path: null, mat, zm, work: null }; this.zones.set(zoneKey(i), z)
      }
      if (i.start && i.route && !z.crew) {
        const p = i.route.p, v: THREE.Vector3[] = [], d = [0]
        for (let k = 0; k + 3 < p.length; k += 2) { const a = at(p[k], p[k + 1], 1.0032), b = at(p[k + 2], p[k + 3], 1.0032), n = Math.max(1, Math.ceil(a.distanceTo(b) * 40)); for (let q = k ? 1 : 0; q <= n; q++) v.push(a.clone().lerp(b, q / n).normalize().multiplyScalar(1.0032)) }
        for (let k = 1; k < v.length; k++) d.push(d[k - 1] + v[k].distanceTo(v[k - 1])); z.path = { v, d }
        z.trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.5, depthWrite: false })); z.trail.renderOrder = 6
        z.crew = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: i.route.kind === 'ship' ? shipTex() : vanTex(), transparent: true, depthWrite: false, depthTest: false })); z.crew.renderOrder = 9; z.group.add(z.trail, z.crew)
      }
      if (i.start && !z.work) { z.work = this.flat(0.1, new THREE.ShaderMaterial({ vertexShader: S.markV, fragmentShader: S.markF, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uTime: time, uKind: { value: 1 }, uK: { value: 1 }, uSeed: { value: Math.random() * 9 }, uCol: { value: col(S.WARN) } } }), i.lat, i.lon, 1.0045); z.work.renderOrder = 8; z.work.visible = false; z.group.add(z.work) }
    }
    const jobs = new Map((this.slow?.jobs ?? []).filter(j => j.kind === 'dc' || j.kind === 'cable').map(j => [j.id, j]))
    for (const [id, o] of this.sites) if (!jobs.has(id)) { this.scene.remove(o); this.sites.delete(id) }
    for (const [id, j] of jobs) if (!this.sites.has(id)) this.sites.set(id, this.addSite(j))
  }
  private addSite(j: Job): THREE.Object3D {
    const g = new THREE.Group(); if (j.p) g.add(this.pathLine(j.p, 0x57d3c3, 0.45)); else { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: craneTex(), transparent: true, depthTest: false })); at(j.lat!, j.lon!, 1.004, m.position); m.userData.px = 30; g.add(m) } g.renderOrder = 6; this.scene.add(g); return g
  }
  private pathLine(p: number[], color: number, opacity: number) { const v: THREE.Vector3[] = []; for (let k = 0; k + 1 < p.length; k += 2) v.push(at(p[k] / 100, p[k + 1] / 100, 1.0026)); const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.012, gapSize: 0.008, depthWrite: false })); l.computeLineDistances(); l.renderOrder = 6; return l }
  setPreview(p: number[] | null, pins: [number, number][] = []) {
    if (this.preview) { this.scene.remove(this.preview); this.preview = null } for (const x of this.pins) this.scene.remove(x); this.pins = []
    if (p) { this.preview = this.pathLine(p, 0x9ff5e6, 0.95); this.scene.add(this.preview) } for (const [a, b] of pins) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinTex(), transparent: true, depthTest: false })); m.center.set(0.5, 0.04); at(a, b, 1.003, m.position); m.userData.px = 40; m.renderOrder = 10; this.pins.push(m); this.scene.add(m) }
  }
  /** A light wave over the place where everything works again. */
  burst(lat: number, lon: number, big = 0.22) { if (!this.em) return; const m = this.flat(big, new THREE.ShaderMaterial({ vertexShader: S.markV, fragmentShader: S.markF, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uKind: { value: 2 }, uK: { value: 0 }, uSeed: { value: 1 }, uCol: { value: col(S.ACCENT) } } }), lat, lon, 1.004); m.renderOrder = 8; this.scene.add(m); this.bursts.push({ m, t0: performance.now() }) }
  private crewPos(z: Zone, i: Incident, t: number) {
    // the crew sets out with its travel stage and stays at the site until the end
    let x = i.start, a = 0; for (const s of i.stages) { if (s.id === 'sail' || s.id === 'drive') { a = clamp((t - x) / s.ms, 0, 1); break } x += s.ms }
    const P = z.path!, want = a * P.d[P.d.length - 1]; let k = 1; while (k < P.d.length - 1 && P.d[k] < want) k++; const f = clamp((want - P.d[k - 1]) / Math.max(1e-9, P.d[k] - P.d[k - 1]), 0, 1); return { p: P.v[k - 1].clone().lerp(P.v[k], f), dir: P.v[k].clone().sub(P.v[k - 1]), a }
  }
  // ------------------------------------------------------------------ frame
  private frame(ms: number) {
    const q = this.quality, dt = Math.min(100, ms - this.last); if (q === 'low' && dt < 30) return; this.last = ms
    this.frames.push(dt); if (this.frames.length > 90) { const avg = this.frames.reduce((a, b) => a + b, 0) / this.frames.length; this.fps = Math.round(1000 / avg); this.frames = []; if (q === 'auto' && document.visibilityState === 'visible') { const max = Math.min(2.25, window.devicePixelRatio); if (avg > 20.5 && this.autoDpr > 1) { this.autoDpr = Math.max(1, this.autoDpr * 0.86); this.resize() } else if (avg < 17.4 && this.autoDpr < max && !this.fly) { this.autoDpr = Math.min(max, this.autoDpr * 1.06); this.resize() } } }
    if (!this.em || !this.snap) { this.r.render(this.scene, this.cam); return }
    const t = this.now(), time = ms / 1000 % 3600; this.em.uniforms.uTime.value = time; const sp = sunPosition(t); at(sp.lat, sp.lon, 1, this.sun)
    const shift = (t / 86400000 * 0.035) % 1; this.cm.uniforms.uShift.value = shift; this.em.uniforms.uCloudShift.value = shift
    this.move(ms, dt); const alt = this.dist - 1, px = (2 * Math.tan((FOV / 2) * RAD) * alt) / this.H; this.cm.uniforms.uAlpha.value = clamp((alt - 0.12) / 0.6, 0, 1) * (this.layer === 'none' ? 0.62 : 0.28); if (this.borders) (this.borders.material as THREE.LineBasicMaterial).opacity = this.layer === 'none' ? clamp(0.5 - alt * 0.16, 0.1, 0.36) : 0.3
    let lv = 0; const need = (22 * px) / RAD; while (lv < LEVELS.length - 1 && LEVELS[lv] < need) lv++; if (this.level < 0 || Math.abs(lv - this.level) > 1 || (lv !== this.level && Math.abs(Math.log(need / LEVELS[Math.max(lv, this.level) - (lv > this.level ? 1 : 0)])) > 0.12)) this.setLevel(lv)
    this.nodeM.uniforms.uPx.value = this.dpr; this.satM.uniforms.uPx.value = this.dpr; this.warM!.uniforms.uPx.value = this.dpr; (this.stars.material as THREE.ShaderMaterial).uniforms.uPx.value = this.dpr
    const cu = this.cabM.uniforms; cu.uRes.value.set(this.W * this.dpr, this.H * this.dpr); cu.uW.value = clamp(1.15 + 0.9 / (alt + 0.35), 1.3, 3) * this.dpr; cu.uZoom.value = clamp(alt * 0.62, 0.05, 1.5); cu.uDim.value = this.layer === 'load' || this.layer === 'uptime' ? 1.15 : clamp(1.05 - alt * 0.11, 0.62, 1)
    for (const i of this.slow?.incidents ?? []) {
      const z = this.zones.get(zoneKey(i)); if (!z) continue; const loss = lossAt(i, t), f = forecast(i, t), size = clamp(26 + Math.sqrt(i.impact.people / 1e6) * 7, 28, 74) * px; z.ring.scale.setScalar(size); z.mat.uniforms.uK.value = i.start ? 0.35 + 0.65 * loss : 1; z.mat.uniforms.uCol.value.set(...(loss < 0.3 && i.start ? S.WARN : S.BAD)); z.zm.uniforms.uK.value = this.selected === i.id ? clamp(loss + 0.25, 0, 1) : 0; z.zone.visible = this.selected === i.id
      if (z.crew && z.path && f) { const c = this.crewPos(z, i, t); z.crew.position.copy(c.p); const up = c.p.clone().normalize(), fw = c.dir.lengthSq() > 1e-12 ? c.dir.clone().projectOnPlane(up).normalize() : new THREE.Vector3(0, 1, 0).projectOnPlane(up).normalize(), rt = fw.clone().cross(up); z.crew.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(rt, fw, up)); z.crew.scale.setScalar((i.route!.kind === 'ship' ? 19 : 14) * px); z.trail!.visible = c.a < 1; z.work!.visible = i.stages[f.stage] && !['sail', 'drive', 'weather', 'locate', 'load', 'pack', 'find'].includes(i.stages[f.stage].id); (z.trail!.material as THREE.LineBasicMaterial).opacity = this.selected === i.id ? 0.8 : 0.32 } else if (z.work) z.work.visible = !!i.start
      if (z.work) z.work.scale.setScalar(30 * px)
    }
    for (const o of this.pins) o.scale.setScalar((o.userData.px as number) * px * 1.1); for (const s of this.sites.values()) s.children.forEach(c => { if (c.userData.px) c.scale.setScalar((c.userData.px as number) * px) })
    this.bursts = this.bursts.filter(b => { const k = (ms - b.t0) / 1700; (b.m.material as THREE.ShaderMaterial).uniforms.uK.value = k; if (k >= 1) { this.scene.remove(b.m); (b.m.material as THREE.ShaderMaterial).dispose(); return false } return true })
    this.r.render(this.scene, this.cam); this.drawLabels(ms)
  }
  private move(ms: number, dt: number) {
    const F = this.fly; if (F) { const k = clamp((ms - F.t0) / F.ms, 0, 1), e = ease(k); this.lat = F.a[0] + (F.b[0] - F.a[0]) * e; this.lon = F.a[1] + (F.b[1] - F.a[1]) * e; this.dist = 1 + Math.exp(Math.log(F.a[2] - 1) + (Math.log(F.b[2] - 1) - Math.log(F.a[2] - 1)) * e) + F.lift * Math.sin(Math.PI * k); if (k >= 1) this.fly = null }
    else if (!this.ptr.size) { const d = Math.exp(-dt / 330); this.lat = clamp(this.lat + this.vLat * dt, -84, 84); this.lon += this.vLon * dt; this.vLat *= d; this.vLon *= d; if (this.spin && !this.selected && this.dist > 2.6 && ms - this.touched > 9000) this.lon += dt * 0.0011 * clamp((ms - this.touched - 9000) / 3000, 0, 1) }
    const P = this.padNow, k = 1 - Math.exp(-dt / 110); for (const s of ['l', 'r', 't', 'b'] as const) P[s] += (this.pad[s] - P[s]) * k
    at(this.lat, this.lon, this.dist, this.cam.position); this.cam.up.set(0, 1, 0); this.cam.lookAt(0, 0, 0); this.cam.near = Math.max(0.004, (this.dist - 1) * 0.25); this.cam.far = 60
    const free = Math.min(this.W - P.l - P.r, this.H - P.t - P.b), z = this.dist > 2 ? clamp(free / Math.min(this.W, this.H), 0.55, 1) : 1; this.cam.zoom += ((z < 1 ? 0.35 + 0.65 * z : 1) * this.fit - this.cam.zoom) * k; this.cam.setViewOffset(this.W, this.H, (P.r - P.l) / 2, (P.b - P.t) / 2, this.W, this.H)
  }
  private get fit() { return this.W < this.H ? clamp((this.W / this.H) * 1.62, 0.6, 1) : 1 }
  flyTo(lat: number, lon: number, dist = 1.75, ms = 1300) { let L = lon; while (L - this.lon > 180) L -= 360; while (L - this.lon < -180) L += 360; const far = Math.hypot(lat - this.lat, L - this.lon); this.fly = { a: [this.lat, this.lon, this.dist], b: [clamp(lat, -82, 82), L, clamp(dist, MIN_D, MAX_D)], t0: performance.now(), ms: ms * clamp(0.6 + far / 160, 0.6, 1.4), lift: far > 25 && dist < 2.6 ? 0.55 * clamp(far / 120, 0.2, 1) : 0 }; this.vLat = this.vLon = 0; this.touched = performance.now() }
  zoomBy(k: number) { const d = clamp(1 + (this.dist - 1) * k, MIN_D, MAX_D); this.flyTo(this.lat, this.lon, d, 420) }
  setPadding(p: Partial<Globe['pad']>) { Object.assign(this.pad, p) }
  // ------------------------------------------------------------------ labels
  setLabels(on: boolean) { this.host.style.display = on ? '' : 'none' }
  private project(v: THREE.Vector3): { x: number; y: number; ok: boolean } { const c = this.cam.position, f = v.dot(c) > v.lengthSq() * 1.02, p = v.clone().project(this.cam); return { x: ((p.x + 1) / 2) * this.W, y: ((1 - p.y) / 2) * this.H, ok: f && p.z < 1 } }
  private drawLabels(ms: number) {
    if (ms - this.labelAt > 260) {
      this.labelAt = ms; const want: { text: string; v: THREE.Vector3; cls: string; dy: number; pr: number }[] = [], alt = this.dist - 1
      for (const i of this.slow?.incidents ?? []) want.push({ text: this.w.cable(i.target)?.name ?? this.w.node(i.target)?.city ?? '', v: at(i.lat, i.lon, 1.004), cls: i.start ? 'fixing' : 'bad', dy: 18, pr: 1e9 + i.impact.people * lossAt(i, this.now()) + (i.id === this.selected ? 1e12 : 0) })
      if (alt < 1.7) for (const m of this.marks) want.push({ text: this.level === 0 ? (this.w.nodes[m.nodes[0]].t === 'land' ? '' : shortName(this.w.nodes[m.nodes[0]])) : m.name, v: at(m.lat, m.lon, 1.0024), cls: '', dy: m.size * 0.62 + 3, pr: m.nodes.reduce((a, k) => a + this.w.nodes[k].srv, 0) })
      want.sort((a, b) => b.pr - a.pr); const boxes: number[][] = []; this.labelSet = []; let n = 0; const max = alt < 0.5 ? 22 : 15
      for (const l of want) { if (n >= max || !l.text) { if (n >= max) break; continue } const p = this.project(l.v); if (!p.ok || p.x < 4 || p.x > this.W - 4 || p.y < this.pad.t || p.y > this.H - this.pad.b) continue; const wd = l.text.length * 6.6 + 10, b = [p.x - wd / 2, p.y + l.dy, p.x + wd / 2, p.y + l.dy + 16]; if (boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue; boxes.push(b)
        const el = (this.labels[n] ??= this.host.appendChild(document.createElement('span'))); if (el.textContent !== l.text) el.textContent = l.text; const cl = 'gl ' + l.cls; if (el.className !== cl) el.className = cl; el.style.opacity = '1'; this.labelSet.push({ el, v: l.v, dy: l.dy }); n++ }
      for (let k = n; k < this.labels.length; k++) this.labels[k].style.opacity = '0'
    }
    for (const l of this.labelSet) { const p = this.project(l.v); l.el.style.transform = `translate(${p.x.toFixed(1)}px,${(p.y + l.dy).toFixed(1)}px) translateX(-50%)`; if (!p.ok) l.el.style.opacity = '0' }
  }
  // ------------------------------------------------------------------ fingers
  private ptr = new Map<number, { x: number; y: number; x0: number; y0: number; t: number }>(); private pinch = 0; private moved = false; private lastTap = 0; private hist: { x: number; y: number; t: number }[] = []
  private input() {
    const c = this.canvas, deg = () => ((2 * Math.tan((FOV / 2) * RAD) * (this.dist - 1)) / this.cam.zoom / this.H / RAD) * (1 + 0.12 * Math.min(2, this.dist - 1))
    c.addEventListener('pointerdown', e => { try { c.setPointerCapture(e.pointerId) } catch { /* synthetic events have no pointer to capture */ } const b = c.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; if (!this.ptr.size) this.moved = false; this.ptr.set(e.pointerId, { x, y, x0: x, y0: y, t: performance.now() }); this.fly = null; this.vLat = this.vLon = 0; this.pinch = 0; this.hist = [{ x, y, t: performance.now() }]; if (this.ptr.size > 1) this.moved = true })
    c.addEventListener('pointermove', e => {
      const p = this.ptr.get(e.pointerId); if (!p) return; const b = c.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, now = performance.now(); this.touched = now
      if (this.ptr.size === 1) { if (!this.moved && Math.hypot(x - p.x0, y - p.y0) < 7) return; this.moved = true; const k = deg(), cl = Math.max(0.25, Math.cos(this.lat * RAD)); this.lon -= ((x - p.x) * k) / cl; this.lat = clamp(this.lat + (y - p.y) * k, -84, 84); this.hist.push({ x, y, t: now }); while (this.hist.length > 2 && now - this.hist[0].t > 90) this.hist.shift(); this.onMove() }
      p.x = x; p.y = y
      if (this.ptr.size === 2) { const [a, q] = [...this.ptr.values()], d = Math.hypot(a.x - q.x, a.y - q.y); if (this.pinch > 0) this.dist = clamp(1 + (this.dist - 1) * (this.pinch / Math.max(20, d)), MIN_D, MAX_D); this.pinch = d; this.onMove() }
    })
    const end = (e: PointerEvent) => {
      const p = this.ptr.get(e.pointerId); if (!p) return; this.ptr.delete(e.pointerId); this.pinch = 0; const now = performance.now(); this.touched = now; if (e.type === 'pointercancel') return
      if (!this.moved && now - p.t < 500) { if (now - this.lastTap < 280) { this.lastTap = 0; this.zoomBy(0.5) } else { this.lastTap = now; const hit = this.pick(p.x, p.y); this.onTap(hit) } return }
      if (!this.ptr.size && this.hist.length > 1) { const a = this.hist[0], z = this.hist[this.hist.length - 1], t = z.t - a.t; if (t > 8 && now - z.t < 60) { const k = deg(), cl = Math.max(0.25, Math.cos(this.lat * RAD)); this.vLon = (-((z.x - a.x) / t) * k) / cl; this.vLat = ((z.y - a.y) / t) * k } }
      const rest = [...this.ptr.values()][0]; if (rest) { rest.x0 = rest.x; rest.y0 = rest.y; this.hist = [{ x: rest.x, y: rest.y, t: now }] }
    }
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end)
    c.addEventListener('wheel', e => { e.preventDefault(); this.fly = null; this.touched = performance.now(); this.dist = clamp(1 + (this.dist - 1) * Math.exp(e.deltaY * 0.0012), MIN_D, MAX_D) }, { passive: false })
  }
  /** Point on the ground under a screen position, or null for the sky. */
  ground(x: number, y: number): { lat: number; lon: number } | null {
    const v = new THREE.Vector3((x / this.W) * 2 - 1, 1 - (y / this.H) * 2, 0.5).unproject(this.cam), o = this.cam.position, d = v.sub(o).normalize(), b = o.dot(d), q = b * b - (o.lengthSq() - 1); if (q < 0) return null; const p = o.clone().addScaledVector(d, -b - Math.sqrt(q)); return { lat: Math.asin(clamp(p.y, -1, 1)) / RAD, lon: Math.atan2(-p.z, p.x) / RAD }
  }
  countryAt(lat: number, lon: number): number { if (!this.idMap) return -1; const x = Math.floor((((lon + 180) / 360) % 1 + 1) % 1 * this.idW), y = clamp(Math.floor(((90 - lat) / 180) * this.idH), 0, this.idH - 1); return this.idMap[y * this.idW + x] - 1 }
  /** Screen position of a place, used by the tutorial and the tests. */
  screen(lat: number, lon: number) { return this.project(at(lat, lon, 1.002)) }
  pick(x: number, y: number): Pick {
    let best: Pick | null = null, bd = 30; const g = this.ground(x, y)
    for (const i of this.slow?.incidents ?? []) { const p = this.project(at(i.lat, i.lon, 1.003)); if (!p.ok) continue; const d = Math.hypot(p.x - x, p.y - y) * 0.6; if (d < bd) { bd = d; best = { kind: 'incident', id: i.id } } }
    for (const j of this.slow?.jobs ?? []) if (j.kind === 'dc') { const p = this.project(at(j.lat!, j.lon!, 1.003)); const d = Math.hypot(p.x - x, p.y - y); if (p.ok && d < Math.min(22, bd)) { bd = d; best = { kind: 'job', id: j.id } } }
    const v = new THREE.Vector3(); for (const m of this.marks) { const p = this.project(at(m.lat, m.lon, 1.0024, v)); if (!p.ok) continue; const d = Math.hypot(p.x - x, p.y - y) - m.size * 0.3; if (d < Math.min(bd, 24)) { bd = d; best = m.nodes.length === 1 ? { kind: 'node', id: this.w.nodes[m.nodes[0]].id } : { kind: 'cluster', nodes: m.nodes.map(k => this.w.nodes[k].id), name: m.name, lat: m.lat, lon: m.lon } } }
    if (best && bd < 16) return best
    if (this.show.cables && g) { let cd = 13, cid = ''; const o = at(g.lat, g.lon), reach = 0.02 + (this.dist - 1) * 0.12; for (const c of this.w.cables) for (const s of c.segs) for (let k = 2; k < s.p.length; k += 2) { const a = at(s.p[k - 2] / 100, s.p[k - 1] / 100, 1.0016), b = at(s.p[k] / 100, s.p[k + 1] / 100, 1.0016); if (Math.min(a.distanceTo(o), b.distanceTo(o)) > reach + 0.03) continue; const p = this.project(a), q = this.project(b); if (!p.ok || !q.ok) continue; const dx = q.x - p.x, dy = q.y - p.y, f = clamp(((x - p.x) * dx + (y - p.y) * dy) / Math.max(1e-6, dx * dx + dy * dy), 0, 1), d = Math.hypot(p.x + dx * f - x, p.y + dy * f - y); if (d < cd) { cd = d; cid = c.id } } if (cid && cd < bd) return { kind: 'cable', id: cid } }
    if (best) return best; if (!g) return { kind: 'sea', lat: 99, lon: 0 }
    const c = this.countryAt(g.lat, g.lon); return c >= 0 ? { kind: 'country', id: 'c:' + this.w.data.countries[c].cc, ...g } : { kind: 'sea', ...g }
  }
  // ------------------------------------------------------------------ housekeeping
  setQuality(q: Quality) { this.quality = q; this.applyQuality() }
  private applyQuality() { const q = this.quality; if (this.clouds) { this.clouds.visible = this.show.clouds && q !== 'low'; this.em.uniforms.uDetail.value = q === 'low' ? 0 : 1; if (!this.show.clouds) this.em.uniforms.uCloudShift.value = 0 } this.resize() }
  private resize() { const p = this.canvas.parentElement!; this.W = Math.max(1, p.clientWidth); this.H = Math.max(1, p.clientHeight); const d = window.devicePixelRatio || 1; this.dpr = this.quality === 'low' ? 1 : this.quality === 'mid' ? Math.min(1.5, d) : this.quality === 'high' ? Math.min(2.75, d) : Math.min(this.autoDpr, d); this.r.setPixelRatio(this.dpr); this.r.setSize(this.W, this.H, false); this.cam.aspect = this.W / this.H; this.cam.updateProjectionMatrix() }
  pause(v: boolean) { this.paused = v; this.last = performance.now() }
  /** A still picture of a region for the share card. */
  shot(lat: number, lon: number, w: number, h: number, dist = 1.9): HTMLCanvasElement {
    const keep = [this.lat, this.lon, this.dist] as const, P = { ...this.padNow }, z = this.cam.zoom; const size = new THREE.Vector2(); this.r.getSize(size); this.r.setPixelRatio(1); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.zoom = 1; this.cam.clearViewOffset(); at(lat, lon, dist, this.cam.position); this.cam.lookAt(0, 0, 0); this.cam.updateProjectionMatrix()
    this.nodeM.uniforms.uPx.value = 1.2; this.cabM.uniforms.uRes.value.set(w, h); this.cabM.uniforms.uW.value = 1.8; this.r.render(this.scene, this.cam); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(this.canvas, 0, 0, w, h)
    ;[this.lat, this.lon, this.dist] = keep; this.padNow = P; this.cam.zoom = z; this.resize(); return c
  }
  /** A small picture for the news. It is drawn aside, so the globe on the screen does not blink. */
  thumb(lat: number, lon: number, dist = 1.7): string {
    const key = `${lat.toFixed(1)}|${lon.toFixed(1)}|${dist}`, have = this.thumbs.get(key); if (have) return have; if (!this.em || !this.snap) return ''
    const w = 336, h = 168, rt = (this.thumbRt ??= new THREE.WebGLRenderTarget(w, h)), c = document.createElement('canvas'), px = new Uint8Array(w * h * 4); c.width = w; c.height = h
    const cam = this.cam.clone(); cam.clearViewOffset(); cam.zoom = 1; cam.aspect = w / h; at(lat, lon, dist, cam.position); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); cam.near = 0.05; cam.updateProjectionMatrix(); cam.updateMatrixWorld()
    const n = this.nodeM.uniforms.uPx, cu = this.cabM.uniforms, keep = [n.value, cu.uRes.value.clone(), cu.uW.value] as const; n.value = 0.8; cu.uRes.value.set(w, h); cu.uW.value = 1.4
    this.r.setRenderTarget(rt); this.r.render(this.scene, cam); this.r.readRenderTargetPixels(rt, 0, 0, w, h, px); this.r.setRenderTarget(null); n.value = keep[0]; cu.uRes.value.copy(keep[1]); cu.uW.value = keep[2]
    const x = c.getContext('2d')!, d = x.createImageData(w, h); for (let y = 0; y < h; y++) d.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255; x.putImageData(d, 0, 0)
    const url = c.toDataURL('image/jpeg', 0.78); if (this.thumbs.size > 80) this.thumbs.delete(this.thumbs.keys().next().value!); this.thumbs.set(key, url); return url
  }
  private thumbs = new Map<string, string>(); private thumbRt?: THREE.WebGLRenderTarget
  stop() { cancelAnimationFrame(this.raf); this.r.dispose() }
}
const PLANE = new THREE.PlaneGeometry(2, 2)
/** Radius of the affected zone on the ground: grows with the number of people, from a city to a part of a continent. */
export const zoneRadius = (i: { impact: { people: number } }) => clamp(0.035 + Math.sqrt(i.impact.people / 1e6) * 0.016, 0.04, 0.32)
/** Worlds number their incidents from one, so the number alone is not enough after a change of the world. */
const zoneKey = (i: Incident) => `${i.id}|${i.target}|${i.at}`
const shortName = (n: { name: string; city: string; t: string }) => (n.t === 'cdn' || n.t === 'dns' ? n.city : n.name.length > 22 ? n.city : n.name)
function draw(w: number, h: number, f: (c: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; return t }
const once = <T,>(f: () => T) => { let v: T | undefined; return () => (v ??= f()) }
const digits = once(() => draw(640, 122, c => { c.fillStyle = '#fff'; c.font = '700 92px "Golos Text Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let i = 0; i < 10; i++) c.fillText(String(i), i * 64 + 32, 66) }))
const shipTex = once(() => draw(96, 96, c => { c.translate(48, 48); c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 6; c.fillStyle = '#f4f1e6'; c.beginPath(); c.moveTo(0, -42); c.quadraticCurveTo(15, -24, 14, 6); c.lineTo(12, 38); c.lineTo(-12, 38); c.lineTo(-14, 6); c.quadraticCurveTo(-15, -24, 0, -42); c.fill(); c.shadowBlur = 0; c.fillStyle = '#d9502f'; c.fillRect(-9, -16, 18, 14); c.fillStyle = '#23414a'; c.beginPath(); c.arc(0, 14, 9, 0, 7); c.fill(); c.strokeStyle = '#57d3c3'; c.lineWidth = 3; c.beginPath(); c.arc(0, 14, 5, 0, 7); c.stroke() }))
const vanTex = once(() => draw(96, 96, c => { c.translate(48, 48); c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 6; c.fillStyle = '#ffd479'; c.beginPath(); c.roundRect(-17, -36, 34, 72, 9); c.fill(); c.shadowBlur = 0; c.fillStyle = '#1d3138'; c.beginPath(); c.roundRect(-13, -27, 26, 14, 4); c.fill(); c.fillStyle = '#d9502f'; c.fillRect(-12, 2, 24, 7) }))
const craneTex = once(() => draw(96, 96, c => { c.strokeStyle = '#ffd479'; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath(); c.moveTo(34, 84); c.lineTo(34, 16); c.moveTo(16, 26); c.lineTo(84, 26); c.moveTo(34, 12); c.lineTo(74, 26); c.moveTo(72, 28); c.lineTo(72, 50); c.moveTo(18, 84); c.lineTo(52, 84); c.stroke(); c.fillStyle = '#57d3c3'; c.fillRect(62, 50, 20, 14) }))
const pinTex = once(() => draw(96, 128, c => { c.fillStyle = '#57d3c3'; c.beginPath(); c.arc(48, 46, 34, Math.PI * 0.85, Math.PI * 0.15); c.lineTo(48, 122); c.closePath(); c.fill(); c.fillStyle = '#0a0f14'; c.beginPath(); c.arc(48, 46, 14, 0, 7); c.fill() }))
