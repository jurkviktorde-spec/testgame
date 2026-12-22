import data from '../src/data/world.json'
import { newGame, Sim } from '../src/sim/sim'
import type { WorldData } from '../src/sim/types'
export const T0 = Date.UTC(2026, 11, 22, 18)
export const world = data as unknown as WorldData
let cal: Sim | null = null
export function sim(seed = 7, time = T0, sandbox = true) { const s = new Sim(world, newGame(seed, time, 'Тест', sandbox)); s.updateNet(); cal ??= s; return s }
export const load = (json: string) => { const s = new Sim(world, JSON.parse(json)); s.updateNet(); return s }
export function play(s: Sim, seconds: number, step = 100) { for (let i = 0; i < (seconds * 1000) / step; i++) s.tick(step) }
export const cable = (s: Sim, name: string) => s.w.cables.find(c => c.name === name)!
