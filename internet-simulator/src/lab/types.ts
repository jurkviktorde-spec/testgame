import type { AttackKind, Atk, Defence } from '../sim/types'

/** Everything here is a board game about numbers: a virus is a list of properties, there is no program behind it. */
export type Rg = 'eu' | 'cis' | 'na' | 'la' | 'me' | 'af' | 'sa' | 'sea' | 'ea' | 'oc'
export type Dev = 0 | 1 | 2 | 3 | 4 /* phones, computers, servers, smart things, terminals */
export type Form = 'worm' | 'trojan' | 'file' | 'bot' | 'ghost'
export type Way = 'mail' | 'chat' | 'site' | 'ads' | 'store' | 'upd' | 'usb' | 'hole' | 'pass' | 'near'
export type Act = 'prank' | 'ads' | 'spy' | 'steal' | 'bank' | 'mine' | 'army' | 'jam' | 'lock' | 'wipe' | 'off'
export type Trick = 'morph' | 'crypt' | 'blind' | 'root' | 'spare' | 'sleep'
/** What the player has put together in the constructor. */
export interface Build {
  nm: string; col: string; sign: number; form: Form; ways: Way[]; aims: Dev[]; acts: Act[]; tricks: Trick[]; hide: number /* 0..4 */
  fire: { k: 'now' | 'after' | 'hand'; h: number /* hours after the release */ }; regs: Rg[] /* empty = everywhere */; spare: boolean /* leaves hospitals alone */; wave: number /* 0..3, size of the first wave */; start: string[] /* countries */
}
export type Help = 'cure' | 'warn' | 'patch' | 'down'
export interface Note { t: number; x: string; k: 'start' | 'grow' | 'def' | 'you' | 'act' | 'end' }
export interface Strain {
  i: string; b: Build; ver: number; at: number; by: number /* -1 = the player, otherwise an invented group */; r: number; t: number
  I: number[]; P: number[]; D: number[] /* infected, protected, broken devices: country × 5 kinds */; C: number[] /* infected ever, by country */; ways: Partial<Record<Way, number>> /* infected by each way */; cum: number; dev: number[] /* infected ever by kind of device */
  sus: number /* 0..1, how close the discovery is */; found: number; sig: number; patch: number; down: number; tests: number /* knowledge about the family, 0..1 */
  fired: number; hush: number; kill: number; help: Partial<Record<Help, number>>; low: number /* since when almost nobody is infected */
  peak: number; peakAt: number; usd: number; loot: number; recs: number; next: number /* the next blow at a server */; hits: number; end: number; ev: Note[]; said: number[] /* milestones already told */
  h: Hist
}
/** Records with a growing step: rows of numbers, the meaning of the columns is known by the owner. */
export interface Hist { a: [step: number, len: number, rows: number[][]][] }
/** A blow of the player at a service that people live by, in chosen countries. */
export interface Op { i: string; sec: Sec; ccs: string[]; kind: AttackKind; at: number; r: number; atk: Atk; usd: number; end: number; log: { t: number; text: string }[]; stage: number }
export interface Own { nm: string; pow: number /* 1..3 */; hide: number /* 0..2 */; army: string /* strain whose devices take part */; bots: number; plan: [Defence, number][] /* what the defenders do and when, ms after the beginning */; more?: number; swap?: number; leave?: number; caught?: boolean }
export type Sec = 'pay' | 'bank' | 'shop' | 'taxi' | 'air' | 'rail' | 'hosp' | 'sos' | 'fuel' | 'power' | 'office' | 'gov'
export interface Bill { i: string; nm: string; k: 'inc' | 'off' | 'brk' | 'vir' | 'op'; a: number; b: number; usd: number; sec: number[]; now: number /* $ an hour */; cc: [string, number][] }
export interface LabState {
  v: 1; t: number; rng: number; n: number; list: Strain[]; past: Strain[]; ops: Op[]; heat: number /* how eagerly the player is looked for, 0..1 */; nextN: number /* the next virus of somebody else */
  dry: Record<string, number[]> /* how far the reserves of a country are used up, by sector */; bill: Bill[]; tot: number[] /* units lost by sector */; usd: number; since: number; h: Hist; ach: number[]
}
