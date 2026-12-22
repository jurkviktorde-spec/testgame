import data from '../src/data/world.json'
import { newGame, Sim } from '../src/sim/sim'
import type { WorldData } from '../src/sim/types'
export const T0 = Date.UTC(2026, 11, 22, 18), H = 3600000, M = 60000, D = 24 * H
export const world = data as unknown as WorldData
export function sim(seed = 7, time = T0, sandbox = true) { const s = new Sim(world, newGame(seed, time, 'Тест', sandbox)); s.flow(); s.updateNet(); return s }
/** A world without random incidents. */
export function quiet(seed = 7, time = T0) { const s = sim(seed, time); s.setFreq('off'); return s }
export const load = (json: string) => { const s = new Sim(world, JSON.parse(json)); s.flow(); s.updateNet(); return s }
/** Plays `ms` of game time at the given speed in frames of 100 real ms. */
export function play(s: Sim, ms: number, speed = 600, frame = 100) { s.s.speed = speed; const end = s.s.time + ms; while (s.s.time < end - 1) s.tick(Math.min(frame, (end - s.s.time) / speed)) }
export const cable = (s: Sim, name: string) => s.w.cables.find(c => c.name === name)!
