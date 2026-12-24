export type Tech = 2 | 3 | 4 | 5
export type HomeTech = 'f' | 'd' | 'c' | 'w' | 's'
/** One carrier of a station: frequency in MHz, technology, channel width in MHz. */
export type Carrier = [f: number, tech: Tech, bw: number]
export type StationKind = 'roof' | 'mast' | 'cow' /* a mobile tower on a truck */
export interface Station {
  i: number; a: number /* lat */; o: number /* lon */; k: StationKind; h: number /* m */; az: number /* direction of the first sector */; n: 0 | 1 | 3 /* sectors, 0 = all round */; t: number /* tilt, degrees */; p: number /* dBm */
  r: Carrier[]; at: number /* works since */; from: number /* ordered */; nm: string; off?: 1; dn?: string /* id of the fault */; till?: number /* a tower on a truck leaves */
}
export interface Zone { i: number; nm: string; poly: number[] /* lat, lon, ... */; tech: HomeTech; from: number; at: number; homes: number; by: [region: number, homes: number][]; node: [number, number]; km: number /* average distance to the node */; cap: number /* Gbit/s of the node */; dn?: string }
export type Aud = 'all' | 'family' | 'youth' | 'business' | 'prepaid'
export interface Tariff {
  i: number; k: 'm' | 'h' | 'b' /* mobile, home, both */; nm: string; pr: number /* local currency a month */; gb: number /* 0 = unlimited */; sp: number /* Mbit/s, 0 = as fast as the network can */; hs: number /* home speed */; min: number /* -1 unlimited */; sms: number; roam: number /* GB abroad */; term: number /* months */; fee: number; off: number /* discount, share */; offM: number /* months of the discount */; aud: Aud
  tv?: 1; ip?: 1; router?: 1; at: number; shut?: 1 /* no new customers */; was?: number /* the version it replaced */; hike?: { at: number; d: number /* change of price, share */ }
}
export type Src = 'self' | 'ads' | 'shops' | 'friends' | 'promo' | 'port'
/** A fault or an accident in the network of a player's brand. */
export interface Fault { i: string; k: FaultKind; at: number; st: number[] /* stations */; zn: number[]; nm: string; why: string; people: number; devices: number; towers: number; start: number; duty: number; stages: { n: string; ms: number }[]; a: number; o: number; end?: number; mine?: boolean; said?: 1 }
export type FaultKind = 'power' | 'fiber' | 'gear' | 'soft' | 'storm' | 'core' | 'dig'
export interface Crowd { i: number; nm: string; kind: 'fest' | 'match' | 'day'; a: number; o: number; n: number; from: number; to: number; told?: 1 }
export interface Ev { t: number; x: string; k: 'price' | 'fault' | 'tower' | 'ad' | 'rival' | 'home' | 'law' | 'info' | 'crowd' }
/** One line of history, see KEYS in engine.ts. */
export type Sample = number[]
export interface Land {
  cc: string; at: number; lic: number[]; st: Station[]; zn: Zone[]; tar: Tariff[]
  subs: Record<number, Record<number, number[]>> /* region -> tariff -> group */
  trunk: number /* Gbit/s bought */; ix: boolean; cache: boolean; roamIn: boolean; roamOut: boolean; esim: boolean; port: boolean
  ads: 0 | 1 | 2 | 3; shops: number; friends: boolean; promo: { off: number; till: number } | null; bundle: number /* discount, share */
  agents: number; masters: number; auto: boolean /* hire people by itself */
  orders: number[] /* homes waiting for a master, by zone order: kept as [zone, tariff, group, n, ...] */; queue: number /* calls waiting */; compl: number /* complaints a day */; stars: number; rep: number
  won: Record<Src, number>; gain: number; lost: number; inc: number; out: number; capex: number; up: number /* ms */; down: number /* ms weighted by the share of people */
  faults: Fault[]; past: { at: number; end: number; nm: string; people: number; towers: number }[]; nextF: number; nextC: number; crowds: Crowd[]
  h5: { t: number; v: Sample }[]; h1: { t: number; v: Sample }[]; hd: { t: number; v: Sample }[]; cut: { t: number; v: Record<string, number> }[]
  ev: Ev[]; plan: Fault[] /* faults that are already drawn for the next weeks, so that Android can tell about them */
}
export interface Brand { i: number; nm: string; col: string; sign: number; mob: boolean; home: boolean; at: number; lands: Land[] }
export interface Rival { nm: string; s: number /* share of the market, % */; p: number /* price against the start */; q: number /* quality 0..1 */; cov: number /* people covered by 4G, share */; c5: number; promo: number /* until */; bad: number /* accident until */; next: number; t: string; k: string; d?: string; m?: number; e?: 1 }
export interface Market { mob: Rival[]; fix: Rival[]; at: number }
export interface IspState { v: 1; brands: Brand[]; mk: Record<string, Market>; rng: number; next: number; real: boolean; t: number }
export const GROUPS = ['Студенты', 'Семьи', 'Пенсионеры', 'Путешественники', 'Геймеры', 'Бизнес'] as const
