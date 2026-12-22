export type NodeType = 'cloud' | 'dc' | 'ix' | 'cdn' | 'dns' | 'net' | 'land' | 'sat'
export type Cont = 'EU' | 'AS' | 'AF' | 'NA' | 'SA' | 'OC'

export interface Country { cc: string; name: string; pop: number; share: number; est?: 1; dev: number; cont: Cont; lat: number; lon: number; tz: [number, number][]; sites: [number, number][] }
export interface Site { name: string; cc: string; lat: number; lon: number }
export interface NetNode {
  id: string; t: NodeType; p: string; code: string; name: string; city: string; cc: string; s: number
  lat: number; lon: number; dx: number; dy: number; srv: number
  op?: string; ip?: string; asn?: number; reg?: Partial<Record<Cont, number>>; tb?: number; cables?: number; custom?: boolean; sat?: number
}
export interface CableSeg { a: number; b: number; km: number; p: number[] }
export interface Cable { id: string; name: string; year: number; km: number; cap: number; owner: string; routed: number; segs: CableSeg[]; lands: string[]; custom?: boolean }
export interface WorldData { countries: Country[]; sites: Site[]; nodes: NetNode[]; cables: Cable[]; land: [number, number, number][]; sat: [number, number, number][] }

export type IncidentKind = 'anchor' | 'quake' | 'power' | 'heat' | 'fire' | 'flood' | 'bgp' | 'dns' | 'cert' | 'update' | 'ddos' | 'disk' | 'viral' | 'overload' | 'off'
export type Frequency = 'off' | 'rare' | 'real' | 'often' | 'chaos'

/** Fixed totals of an incident. They never change after detection, so every screen and the notification show the same numbers. */
export interface Impact { people: number; devices: number; servers: number; by: [number, number][] /* country index, people */ }

export interface Incident {
  id: string; kind: IncidentKind; target: string; seg: number /* cable segment or -1 */
  at: number; endAt?: number
  title: string; text: string; cause: string; place: string
  lat: number; lon: number
  impact: Impact
  progress: number          // 0..1, repair progress; the duty team moves it slowly, the player quickly
  mode: 'wait' | 'fix'      // wait: duty team works at its own pace
  method: string; boost: number
  bypass: boolean
  autoS: number; fixS: number  // full repair time in player seconds (screen open)
  played: number            // player seconds since start
  log: { t: number; text: string }[]
  manual?: boolean; stars?: number; byPlayer?: boolean; seen?: boolean; bg?: boolean
}
export interface PlannedIncident { id: string; at: number; kind: IncidentKind; target: string; seg: number; r: number; impact: Impact }
/** A button pressed in an Android notification while the game was closed (wall clock time). */
export interface NativeAction { id: string; at: number }

export interface NodeState {
  on: boolean; boost: number; cool: number; shield: number; redun: number; wear: number; sw: number; swPrev: number
  staff: number; gens: number; maint: boolean; racks: number; links: number; prio: number; bypass: boolean
  cut?: string[] /* halls, racks and servers switched off by hand: "3", "3.17", "3.17.5" */
}
export interface CableState { on: boolean; boost: number; shield: number; prio: number; bypass: boolean; wear: number }
export interface Rule { id: string; on: boolean; metric: 'load' | 'temp' | 'wear' | 'incident' | 'offline'; op: '>' | '<'; value: number; action: 'reroute' | 'cool' | 'boost' | 'maintain' | 'repair' | 'shield'; hits: number }

export interface NewsItem { id: number; t: number; kind: 'bad' | 'good' | 'info' | 'user'; text: string; who?: string; inc?: string }
export interface DayStat { d: number; n: number; fixed: number; lost: number /* person-minutes */; demand: number; peak: number }
export interface HistoryItem { id: string; kind: IncidentKind; target: string; title: string; cause: string; place: string; at: number; end: number; people: number; devices: number; servers: number; countries: [number, number][]; stars: number; byPlayer: boolean; method: string; lat: number; lon: number; bg?: boolean; log: { t: number; text: string }[]; curve: number[] }
export interface Stats {
  since: number; total: number; fixed: number; auto: number; stars3: number; servedMin: number; demandMin: number
  lastBad: number; bestGap: number; biggest: { title: string; people: number; at: number } | null
  byKind: Record<string, number>; days: DayStat[]; spent: number; earned: number; built: number; fastest: number; regained: number; maxOnline: number
}
export interface ScenarioRun { id: string; step: number; startReal: number; left: number; score: number; done?: 'win' | 'lose'; stars?: number; peak: number; fixed: number; goal: number }

/** Something the player switched off by hand. Shares, not head counts: the effect follows the daily rhythm. */
export interface ManualOff { at: number; w: number /* 0..1, how much of the object is off */; servers: number; by: [number, number][] /* country index, share */ }
/** The event journal: the single source for every uptime figure. */
export interface JournalEntry {
  i: string; t: string /* target id */; k: IncidentKind; a: number; b: number /* 0 = still going on */; w: number; m?: 1 /* manual */
  eff: number /* severity integrated over time, ms */; ws: number /* share of people online in the world */; c: [number, number][] /* country index, share */; p: number; n: string /* title */
}
export interface OldEntity { n: number; m: number; down: number; manual: number; longest: number; fixSum: number; days: Record<number, [number, number, number]> /* day -> ms down, ms manual, incidents */ }

export interface GameState {
  v: 1; seed: number; rng: number; time: number; speed: number; name: string
  nodes: Record<string, Partial<NodeState>>; cables: Record<string, Partial<CableState>>
  custom: { nodes: NetNode[]; cables: Cable[]; sites: Site[]; land: [number, number, number][]; sats: { id: string; name: string; at: number; n: number }[] }
  incidents: Incident[]; offs: Record<string, ManualOff>; journal: JournalEntry[]; old: Record<string, OldEntity>
  load: number /* traffic multiplier */; worldEvents: boolean
  history: HistoryItem[]; queue: PlannedIncident[]; nextId: number
  freq: Frequency; nextIn: number /* player seconds until the next random incident while the game is open */; trust: number; stats: Stats; news: NewsItem[]; rules: Rule[]
  ach: Record<string, number>; fav: string[]; scenario: ScenarioRun | null; sandbox: boolean
  savedAt: number /* wall clock of the save */; planId: string
  intro: boolean
}
