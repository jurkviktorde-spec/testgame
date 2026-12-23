import data from '../src/data/world.json'
import { newGame, Sim } from '../src/sim/sim'
import type { WorldData } from '../src/sim/types'
export const T0 = Date.UTC(2026, 11, 22, 18), H = 3600000, M = 60000, D = 24 * H
export const world = data as unknown as WorldData
export function sim(seed = 7, time = T0, sandbox = true) { const s = new Sim(world, newGame(seed, time, 'Тест', sandbox)); s.flow(); s.updateNet(); return s }
/** A world without random incidents. */
export function quiet(seed = 7, time = T0) { const s = sim(seed, time); s.setFreq('off'); s.setAtkFreq('off'); return s }
export const load = (json: string) => { const s = new Sim(world, JSON.parse(json)); s.flow(); s.updateNet(); return s }
/** An open game lives through `ms` of time. The clock of the test moves by `speed` × `frame` ms at once: the simulation does not depend on the size of its steps. */
export function play(s: Sim, ms: number, speed = 600, frame = 100) { const end = s.s.time + ms; while (s.s.time < end - 1) s.tick(Math.min(frame * speed, end - s.s.time)) }
/** Plays until the condition is met, at most `max` ms. */
export function until(s: Sim, done: () => boolean, max: number, step = 5 * M) { const end = s.s.time + max; while (!done() && s.s.time < end) s.tick(step); return done() }
export const cable = (s: Sim, name: string) => s.w.cables.find(c => c.name === name)!
