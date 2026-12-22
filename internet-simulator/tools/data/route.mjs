// Stage 2: routes every cable segment over water (A* on a 0.25 degree grid built from Natural Earth land), builds the land mesh.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const DIR = new URL('.', import.meta.url).pathname
const base = JSON.parse(fs.readFileSync(DIR + 'build/base.json', 'utf8'))
const W = 1440, H = 720
const land = new Uint8Array(fs.readFileSync(DIR + 'build/landmask.bin')) // 0..255 land share
const R = Math.PI / 180
const km = (a, b) => { const h = Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))) }
const cell = (lat, lon) => { const x = Math.floor((((lon + 180) % 360) + 360) % 360 * 4), y = Math.min(H - 1, Math.max(0, Math.floor((90 - lat) * 4))); return y * W + x }
const cLat = i => 90 - (Math.floor(i / W) + .5) / 4, cLon = i => (i % W + .5) / 4 - 180

function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) } return h >>> 0 }
// smooth value noise so that parallel cables take visibly different paths
function noise(seed) {
  const gw = 48, gh = 24, g = new Float32Array(gw * gh); let s = seed || 1
  for (let i = 0; i < g.length; i++) { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; g[i] = ((s >>> 0) % 1000) / 1000 }
  return i => { const x = (i % W) / W * gw, y = Math.floor(i / W) / H * gh, x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, x1 = (x0 + 1) % gw, y1 = Math.min(gh - 1, y0 + 1)
    return (g[y0 * gw + x0] * (1 - fx) + g[y0 * gw + x1] * fx) * (1 - fy) + (g[y1 * gw + x0] * (1 - fx) + g[y1 * gw + x1] * fx) * fy }
}
const near = new Float32Array(W * H) // coast proximity 0..1
{ let a = Float32Array.from(land, v => v > 110 ? 1 : 0)
  for (let k = 0; k < 6; k++) { const b = new Float32Array(W * H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = a[y * W + x]; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const yy = y + dy; if (yy >= 0 && yy < H) m = Math.max(m, a[yy * W + (x + dx + W) % W] - .17) } b[y * W + x] = m } a = b }
  near.set(a) }
const G = new Float32Array(W * H), F = new Int32Array(W * H), ST = new Uint32Array(W * H); let stamp = 0
function astar(A, B, seed) {
  stamp++; const n = noise(seed), s = cell(...A), t = cell(...B), T = [cLat(t), cLon(t)]
  const heap = [], hv = []
  const push = (i, v) => { let p = heap.length; heap.push(i); hv.push(v); while (p) { const q = (p - 1) >> 1; if (hv[q] <= v) break; heap[p] = heap[q]; hv[p] = hv[q]; p = q } heap[p] = i; hv[p] = v }
  const pop = () => { const r = heap[0], i = heap.pop(), v = hv.pop(); if (heap.length) { let p = 0; for (;;) { let c = 2 * p + 1; if (c >= heap.length) break; if (c + 1 < heap.length && hv[c + 1] < hv[c]) c++; if (hv[c] >= v) break; heap[p] = heap[c]; hv[p] = hv[c]; p = c } heap[p] = i; hv[p] = v } return r }
  G[s] = 0; ST[s] = stamp; F[s] = -1; push(s, 0); const done = new Uint8Array(W * H)
  while (heap.length) {
    const c = pop(); if (done[c]) continue; done[c] = 1; if (c === t) break
    const y = Math.floor(c / W), x = c % W, la = cLat(c)
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue; const yy = y + dy; if (yy < 12 || yy >= H - 60) continue
      const m = yy * W + (x + dx + W) % W; if (done[m]) continue
      const d = 27.8 * Math.hypot(dy, dx * Math.cos((la + cLat(m)) / 2 * R))
      const w = land[m] > 150 ? 40 : land[m] > 60 ? 4 : 1
      const g = G[c] + d * w * (1 + near[m] * .35 + n(m) * .55)
      if (ST[m] !== stamp || g < G[m]) { ST[m] = stamp; G[m] = g; F[m] = c; push(m, g + km([cLat(m), cLon(m)], T) * .98) }
    }
  }
  const p = []; for (let c = t; c !== -1; c = F[c]) p.push([cLat(c), cLon(c)]); return p.reverse()
}
const unwrap = p => { for (let i = 1; i < p.length; i++) { while (p[i][1] - p[i - 1][1] > 180) p[i][1] -= 360; while (p[i][1] - p[i - 1][1] < -180) p[i][1] += 360 } return p }
const vec = p => [Math.cos(p[0] * R) * Math.cos(p[1] * R), Math.cos(p[0] * R) * Math.sin(p[1] * R), Math.sin(p[0] * R)]
// great-circle arc from a to b with a sideways bulge (km), n+1 points
function arc(a, b, bulge, n) {
  const A = vec(a), B = vec(b), w = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]))), out = []
  const N = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], nl = Math.hypot(...N) || 1
  for (let i = 0; i <= n; i++) { const f = i / n, s1 = w < 1e-6 ? 1 - f : Math.sin((1 - f) * w) / Math.sin(w), s2 = w < 1e-6 ? f : Math.sin(f * w) / Math.sin(w), k = bulge / 6371 * Math.sin(Math.PI * f) / nl
    const v = [0, 1, 2].map(j => A[j] * s1 + B[j] * s2 + N[j] * k), l = Math.hypot(...v); out.push([Math.asin(v[2] / l) / R, Math.atan2(v[1], v[0]) / R]) }
  return out
}
const wetPath = p => { for (let i = 1; i < p.length - 1; i++) if (land[cell(...p[i])] > 90) return false; return true }
function route(A, B, seed) {
  const p = astar(A, B, seed); p[0] = [...A]; p[p.length - 1] = [...B]
  let i = 0, r = [[...A]], h = seed
  while (i < p.length - 1) {
    let best = null, step = 1
    for (let j = p.length - 1; j > i + 1; j -= Math.max(1, (j - i) >> 3)) {
      const d = km(p[i], p[j]); if (d > 9000) continue
      h = Math.imul(h ^ (h >>> 13), 1540483477) >>> 0
      const q = arc(p[i], p[j], d * (((h % 1000) / 1000) - .5) * .11, Math.max(3, Math.ceil(d / 25)))
      if (wetPath(q)) { best = q; step = j - i; break }
    }
    if (!best) best = [p[i], p[i + 1]]
    r.push(...best.slice(1)); i += step
  }
  r = unwrap(r)
  for (let k = 0; k < 6; k++) r = r.map((x, i) => i && i < r.length - 1 ? [(r[i - 1][0] + 2 * x[0] + r[i + 1][0]) / 4, (r[i - 1][1] + 2 * x[1] + r[i + 1][1]) / 4] : x)
  return r
}
function resample(p, step) {
  const out = [p[0]]; let acc = 0
  for (let i = 1; i < p.length; i++) { const d = km(p[i - 1], p[i]); acc += d; if (d > step) { const n = Math.ceil(d / step); for (let k = 1; k < n; k++) out.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k / n, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k / n]); out.push(p[i]); acc = 0 } else if (acc > step * .6 || i === p.length - 1) { out.push(p[i]); acc = 0 } }
  return out
}
const len = p => { let s = 0; for (let i = 1; i < p.length; i++) s += km(p[i - 1], p[i]); return s }
const q = v => Math.round(v * 100)

// sites = clusters of nodes within 45 km
const sites = [], siteOf = new Map()
const order = { cloud: 0, dc: 1, ix: 2, net: 3, cdn: 4, dns: 5, land: 6 }
const nodes = base.nodes
for (const n of [...nodes].sort((a, b) => order[a.t] - order[b.t] || b.srv - a.srv)) {
  let s = sites.findIndex(s => km([s.lat, s.lon], [n.lat, n.lon]) < 45 && (s.cc === n.cc || km([s.lat, s.lon], [n.lat, n.lon]) < 12))
  if (s < 0) { s = sites.length; sites.push({ name: n.cityRu, cc: n.cc, lat: n.lat, lon: n.lon, land: 0 }) }
  siteOf.set(n.id, s)
}
// countries without any site get one at their largest city / label point
const cc2sites = {}; sites.forEach((s, i) => (cc2sites[s.cc] ??= []).push(i))
for (const c of base.countries) if (!cc2sites[c.cc]) {
  const big = base.cities.filter(x => x.cc === c.cc).sort((a, b) => b.pop - a.pop)[0]
  sites.push({ name: big ? big.ru : c.name, cc: c.cc, lat: big ? big.lat : c.lat, lon: big ? big.lon : c.lon, land: 0, gw: 1 }); cc2sites[c.cc] = [sites.length - 1]
}
// big countries: add a site at large cities that have none nearby, so that people have a local entry point
for (const x of base.cities.filter(x => x.pop > 1.5e6 && base.countries.some(c => c.cc === x.cc)).sort((a, b) => b.pop - a.pop)) if (!sites.some(s => s.cc === x.cc && km([s.lat, s.lon], [x.lat, x.lon]) < 180)) { sites.push({ name: x.ru, cc: x.cc, lat: x.lat, lon: x.lon, land: 0, gw: 1 }); cc2sites[x.cc].push(sites.length - 1) }

// cables
const t0 = Date.now(); let segCount = 0
const cables = base.cables.map(c => {
  const segs = []; let total = 0
  for (const ch of c.chains) for (let i = 0; i + 1 < ch.length; i++) {
    const [A, B] = [ch[i], ch[i + 1]].map(k => nodes.find(n => n.key === k)); if (A === B) continue
    const p = resample(route([A.lat, A.lon], [B.lat, B.lon], hash(c.name)), c.km > 6000 ? 160 : 90); const l = len(p); total += l
    segs.push({ a: siteOf.get(A.id), b: siteOf.get(B.id), km: Math.round(l), p: p.flatMap(x => [q(x[0]), q(x[1])]) }); segCount++
  }
  return { id: 'cable:' + c.name.toLowerCase().replace(/[^a-zа-я0-9²]+/gi, '-').replace(/^-|-$/g, ''), name: c.name, year: c.year, km: c.km, cap: c.cap, owner: c.owner, routed: Math.round(total), segs, lands: [...new Set(c.chains.flat())].map(k => nodes.find(n => n.key === k).id) }
})
console.log('routed', segCount, 'segments in', Date.now() - t0, 'ms')
const off = cables.filter(c => c.km && Math.abs(c.routed / c.km - 1) > .5).map(c => `${c.name} ${c.routed}/${c.km}`); console.log('length differs >50%:', off.join('; '))

// land mesh: relative neighbourhood graph over sites on connected dry land
const dry = (a, b) => { const d = km([a.lat, a.lon], [b.lat, b.lon]), n = Math.max(2, Math.ceil(d / 15)); let wetKm = 0; for (let i = 1; i < n; i++) { const f = i / n, lat = a.lat + (b.lat - a.lat) * f; if (land[cell(lat, a.lon + (b.lon - a.lon) * f)] < 40) wetKm += d / n } return wetKm < 25 }
const land_ = []
const D = (i, j) => km([sites[i].lat, sites[i].lon], [sites[j].lat, sites[j].lon])
for (let i = 0; i < sites.length; i++) for (let j = i + 1; j < sites.length; j++) {
  const d = D(i, j); if (d > 3200 || Math.abs(sites[i].lon - sites[j].lon) > 180) continue
  let ok = true; const s = d * .93
  for (let k = 0; k < sites.length && ok; k++) if (k !== i && k !== j && Math.abs(sites[k].lat - sites[i].lat) < 30 && D(i, k) < s && D(j, k) < s) ok = false
  if (ok && dry(sites[i], sites[j])) land_.push([i, j, d])
}
// connect isolated components by satellite links to the nearest hub
const comp = sites.map((_, i) => i), find = x => comp[x] === x ? x : (comp[x] = find(comp[x]))
for (const [a, b] of land_) comp[find(a)] = find(b)
for (const c of cables) for (const s of c.segs) comp[find(s.a)] = find(s.b)
const count = {}; sites.forEach((_, i) => count[find(i)] = (count[find(i)] || 0) + 1)
const main = +Object.entries(count).sort((a, b) => b[1] - a[1])[0][0]; const sat = []
for (let i = 0; i < sites.length; i++) if (find(i) !== find(main)) { let best = -1; for (let j = 0; j < sites.length; j++) if (find(j) === find(main) && !sites[j].gw && (best < 0 || D(i, j) < D(i, best))) best = j; let dom = -1; for (let j = 0; j < sites.length; j++) if (find(j) === find(main) && sites[j].cc === sites[i].cc && (dom < 0 || D(i, j) < D(i, dom))) dom = j; if (dom >= 0 && D(i, dom) < 900) land_.push([i, dom, D(i, dom)]); else sat.push([i, best, D(i, best)]); comp[find(i)] = find(main) }
console.log('sites', sites.length, 'land links', land_.length, 'satellite links', sat.map(s => sites[s[0]].name).join(', '))

// display offsets for many nodes in one city: sunflower spiral
const cnt = {}
const outNodes = nodes.map(n => { const s = siteOf.get(n.id), k = cnt[s] = (cnt[s] ?? -1) + 1, r = .11 * Math.sqrt(k), a = k * 2.39996; return { id: n.id, t: n.t, p: n.p, code: n.code, name: n.name, city: n.cityRu, cc: n.cc, s, lat: +n.lat.toFixed(3), lon: +n.lon.toFixed(3), dx: +(r * Math.cos(a) / Math.cos(n.lat * R)).toFixed(3), dy: +(r * Math.sin(a)).toFixed(3), srv: n.srv, ...(n.op && { op: n.op, ip: n.ip }), ...(n.asn && { asn: n.asn, reg: n.reg }), ...(n.tb && { tb: n.tb }), ...(n.cables && { cables: n.cables.length }) } })
const world = {
  countries: base.countries.map(c => { const list = cc2sites[c.cc]; const w = list.map(i => { const near = base.cities.filter(x => x.cc === c.cc && !list.some(j => j !== i && km([sites[j].lat, sites[j].lon], [x.lat, x.lon]) < km([sites[i].lat, sites[i].lon], [x.lat, x.lon]))).reduce((s, x) => s + x.pop, 0); return [i, near + 1e4] }); const top = w.sort((a, b) => b[1] - a[1]).slice(0, 14), sum = top.reduce((s, x) => s + x[1], 0)
    const dev = Math.min(4.2, Math.max(1.15, .62 * Math.log10(Math.max(500, c.gdp)) - .15 + (c.gdp > 25000 ? .75 : 0)))
    return { cc: c.cc, name: c.name, pop: c.pop, share: c.share, ...(c.est && { est: 1 }), dev: +dev.toFixed(2), cont: c.cont, lat: +c.lat.toFixed(2), lon: +c.lon.toFixed(2), tz: c.tz, sites: top.map(([i, v]) => [i, +(v / sum).toFixed(4)]) } }),
  sites: sites.map(s => ({ name: s.name, cc: s.cc, lat: +s.lat.toFixed(3), lon: +s.lon.toFixed(3) })),
  nodes: outNodes, cables, land: land_.map(l => [l[0], l[1], Math.round(l[2])]), sat: sat.map(l => [l[0], l[1], Math.round(l[2])]),
}
fs.mkdirSync(DIR + '../../src/data', { recursive: true })
fs.writeFileSync(DIR + '../../src/data/world.json', JSON.stringify(world))
console.log('world.json', (fs.statSync(DIR + '../../src/data/world.json').size / 1024) | 0, 'KB; points', cables.reduce((s, c) => s + c.segs.reduce((t, x) => t + x.p.length / 2, 0), 0))
