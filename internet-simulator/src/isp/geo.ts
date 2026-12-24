/** Population, heights and regions in cells of a Web Mercator grid (32768 x 32768, about 0.8 km in Europe), loaded in blocks of 2048 cells. */
export const GN = 32768, BLOCK = 2048
export const gridX = (lon: number) => ((lon + 180) / 360) * GN
export const gridY = (lat: number) => ((1 - Math.asinh(Math.tan((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180)) / Math.PI) / 2) * GN
export const lonOf = (x: number) => (x / GN) * 360 - 180
export const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / GN))) * 180) / Math.PI
/** Side of a cell in this row, km. */
export const cellKm = (y: number) => 40075.017 / GN / Math.cosh(Math.PI * (1 - (2 * y) / GN))
const PEOPLE = Float32Array.from({ length: 256 }, (_, q) => 2 ** (q / 6) - 1), HEIGHT = Float32Array.from({ length: 256 }, (_, q) => q * q * 0.14), ROUGH = Float32Array.from({ length: 256 }, (_, q) => 10 * (2 ** (q / 4) - 1))
export type Loader = (path: string) => Promise<Uint8Array | null>
interface Block { pop: Uint8Array | null; h: Uint8Array | null; ro: Uint8Array | null; reg: Uint16Array | null; used: number }
export async function gunzip(b: Uint8Array): Promise<Uint8Array> { return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) }
const KEEP = 18
export class Geo {
  private blocks = new Map<number, Block>(); /** Blocks under the networks of the player: the coverage is calculated from them at any moment, so they are never thrown away. */
  private pins = new Set<number>(); private wait = new Map<number, Promise<void>>(); private n = 0; private last = -1; private lastB: Block | null = null
  constructor(private load: Loader) {}
  private async fetchBlock(k: number) {
    const name = `${k & 15}_${k >> 4}.bin`, get = async (l: string) => { const b = await this.load(`${l}/${name}`); return b ? gunzip(b) : null }, [pop, hh, rr] = await Promise.all([get('pop'), get('height'), get('region')])
    let h: Uint8Array | null = null, ro: Uint8Array | null = null, reg: Uint16Array | null = null
    if (hh) { const n = 512 * 512; h = new Uint8Array(n); for (let y = 0; y < 512; y++) { let a = 0; for (let x = 0; x < 512; x++) { a = (a + hh[y * 512 + x]) & 255; h[y * 512 + x] = a } } ro = hh.slice(n) }
    if (rr) { const n = 1024 * 1024; reg = new Uint16Array(n); for (let y = 0; y < 1024; y++) { let a = 0; for (let x = 0; x < 1024; x++) { const i = y * 1024 + x; a = (a + rr[i] + (rr[n + i] << 8)) & 65535; reg[i] = a } } }
    if (this.blocks.size >= KEEP) { const old = [...this.blocks].filter(b => !this.pins.has(b[0])).sort((a, b) => a[1].used - b[1].used)[0]; if (old) { this.blocks.delete(old[0]); this.last = -1 } }
    this.blocks.set(k, { pop, h, ro, reg, used: ++this.n })
  }
  private key(x: number, y: number) { return (((y | 0) >> 11) << 4) | ((x | 0) >> 11) }
  /** Loads everything around these cells. After that the readings below are immediate. */
  async need(x0: number, y0: number, x1: number, y1: number) {
    const l: Promise<void>[] = []
    for (let by = Math.max(0, y0) >> 11; by <= Math.min(GN - 1, y1) >> 11; by++) for (let bx = Math.max(0, x0) >> 11; bx <= Math.min(GN - 1, x1) >> 11; bx++) { const k = (by << 4) | bx, b = this.blocks.get(k); if (b) { b.used = ++this.n; continue } let p = this.wait.get(k); if (!p) { p = this.fetchBlock(k).finally(() => this.wait.delete(k)); this.wait.set(k, p) } l.push(p) }
    await Promise.all(l)
  }
  around(lat: number, lon: number, km = 40) { const x = gridX(lon), y = gridY(lat), r = km / cellKm(y); return this.need(x - r, y - r, x + r, y + r) }
  hold(lat: number, lon: number, km = 45) { const x = gridX(lon), y = gridY(lat), r = km / cellKm(y); for (let by = Math.max(0, y - r) >> 11; by <= Math.min(GN - 1, y + r) >> 11; by++) for (let bx = Math.max(0, x - r) >> 11; bx <= Math.min(GN - 1, x + r) >> 11; bx++) this.pins.add((by << 4) | bx); return this.around(lat, lon, km) }
  has(x: number, y: number) { return this.blocks.has(this.key(x, y)) }
  private at(x: number, y: number): Block | null { const k = this.key(x, y); if (k !== this.last) { this.last = k; this.lastB = this.blocks.get(k) ?? null } return this.lastB }
  /** People in a cell. */
  people(x: number, y: number) { const b = this.at(x, y); return b?.pop ? PEOPLE[b.pop[((y & 2047) << 11) | (x & 2047)]] : 0 }
  ground(x: number, y: number) { const b = this.at(x, y); return b?.h ? HEIGHT[b.h[(((y & 2047) >> 2) << 9) | ((x & 2047) >> 2)]] : 0 }
  rough(x: number, y: number) { const b = this.at(x, y); return b?.ro ? ROUGH[b.ro[(((y & 2047) >> 2) << 9) | ((x & 2047) >> 2)]] : 0 }
  /** Number of the region (from 1), 0 in the sea. */
  region(x: number, y: number) { const b = this.at(x, y); return b?.reg ? b.reg[(((y & 2047) >> 1) << 10) | ((x & 2047) >> 1)] : 0 }
  /** People per square km, smoothed over the neighbouring cells. */
  density(fx: number, fy: number) {
    const x = Math.floor(fx - 0.5), y = Math.floor(fy - 0.5), u = fx - 0.5 - x, v = fy - 0.5 - y, a = cellKm(fy) ** 2
    return ((this.people(x, y) * (1 - u) + this.people(x + 1, y) * u) * (1 - v) + (this.people(x, y + 1) * (1 - u) + this.people(x + 1, y + 1) * u) * v) / a
  }
}
/** Pieces of the map packed in one file: length of the index, index, data. */
export function unpack(b: Uint8Array): Map<string, Uint8Array> { const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true), ix = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as Record<string, [number, number]>, m = new Map<string, Uint8Array>(); for (const k in ix) m.set(k, b.subarray(4 + n + ix[k][0], 4 + n + ix[k][0] + ix[k][1])); return m }
