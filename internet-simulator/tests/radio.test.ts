import { describe, expect, it } from 'vitest'
import { Cover, reach, spot } from '../src/isp/radio'
import { gridX, gridY } from '../src/isp/geo'
import type { Carrier, Station } from '../src/isp/types'
import { newGeo } from './isp-helpers'

const geo = newGeo(), st = (i: number, a: number, o: number, r: Carrier[], x: Partial<Station> = {}): Station => ({ i, a, o, k: 'roof', h: 30, az: 0, n: 3, t: 4, p: 46, r, at: 0, from: 0, nm: '', ...x })
const covered = (c: Cover) => [...c.reg.values()].reduce((a, r) => a + r.in4, 0)
const only = async (s: Station) => { await geo.around(s.a, s.o); const c = new Cover(geo); c.touch(s); c.flush(1); return c }
describe('radio', () => {
  it('low frequencies reach farther, high ones are faster near the mast', async () => {
    await geo.around(52.52, 13.4); const near = (c: Carrier) => spot(geo, [st(1, 52.52, 13.4, [c])], gridX(13.403), gridY(52.523), 1), low: Carrier = [800, 4, 10], high: Carrier = [3500, 5, 80]
    console.log('reach', [700, 800, 1800, 2600, 3500].map(f => [f, reach(st(1, 52.52, 13.4, []), [f, f > 3000 ? 5 : 4, f > 3000 ? 80 : 20], 12000).toFixed(2), reach(st(1, 52.52, 13.4, []), [f, f > 3000 ? 5 : 4, f > 3000 ? 80 : 20], 40).toFixed(2)]), near(low), near(high))
    expect(reach(st(1, 52.52, 13.4, []), low, 10000)).toBeGreaterThan(reach(st(1, 52.52, 13.4, []), high, 10000) * 1.4); expect(near(high).spd).toBeGreaterThan(near(low).spd * 5)
  })
  it('more power and height cover more people, turning a sector moves the coverage', async () => {
    const a = covered(await only(st(1, 52.4, 13.05, [[1800, 4, 20]], { p: 40 }))), b = covered(await only(st(1, 52.4, 13.05, [[1800, 4, 20]], { p: 48 }))), h = covered(await only(st(1, 52.4, 13.05, [[1800, 4, 20]], { p: 40, h: 60 }))); console.log('people', a, b, h); expect(b).toBeGreaterThan(a * 1.15); expect(h).toBeGreaterThan(a)
    const sig = (az: number) => spot(geo, [st(1, 52.4, 13.05, [[1800, 4, 20]], { n: 1, az })], gridX(13.05), gridY(52.42), 1).any; expect(sig(0)).toBeGreaterThan(sig(180) + 15)
  })
  it('stations on one frequency disturb each other', async () => {
    const x = gridX(13.41), y = gridY(52.52), one = spot(geo, [st(1, 52.52, 13.4, [[1800, 4, 20]])], x, y, 1), two = spot(geo, [st(1, 52.52, 13.4, [[1800, 4, 20]]), st(2, 52.52, 13.428, [[1800, 4, 20]])], x, y, 1), other = spot(geo, [st(1, 52.52, 13.4, [[1800, 4, 20]]), st(2, 52.52, 13.428, [[2100, 4, 20]])], x, y, 1); expect(two.spd).toBeLessThan(one.spd); expect(other.spd).toBeGreaterThanOrEqual(one.spd)
  })
  it('five thousand stations are recomputed quickly', async () => {
    await geo.need(gridX(6), gridY(54), gridX(15), gridY(47.5)); const c = new Cover(geo); let k = 1; const l: Station[] = []
    for (let i = 0; i < 5000; i++) { const a = 47.8 + ((i * 0.618034) % 1) * 6.2, o = 7 + ((i * 0.7548777) % 1) * 7; l.push(st(k++, a, o, [[800, 4, 10], [1800, 4, 20], [3500, 5, 80]])) }
    let t = performance.now(); for (const s of l) c.touch(s); c.flush(1); const all = performance.now() - t; t = performance.now(); l[2500].p = 40; c.touch(l[2500]); c.flush(1); const oneMs = performance.now() - t
    console.log('5000 stations', all.toFixed(0), 'ms, one change', oneMs.toFixed(0), 'ms, people', covered(c) / 1e6, 'chunks', c.chunks.size); expect(oneMs).toBeLessThan(1500)
  })
})
