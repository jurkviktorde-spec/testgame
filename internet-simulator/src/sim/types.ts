export type NodeType = 'cloud' | 'dc' | 'ix' | 'cdn' | 'dns' | 'net' | 'land' | 'sat'
export type Cont = 'EU' | 'AS' | 'AF' | 'NA' | 'SA' | 'OC'

export interface Country { cc: string; name: string; pop: number; share: number; est?: 1; dev: number; cont: Cont; lat: number; lon: number; tz: [number, number][]; sites: [number, number][] }
export interface Site { name: string; cc: string; lat: number; lon: number }
export interface NetNode {
  id: string; t: NodeType; p: string; code: string; name: string; city: string; cc: string; s: number
  lat: number; lon: number; dx: number; dy: number; srv: number
  op?: string; ip?: string; asn?: number; reg?: Partial<Record<Cont, number>>; tb?: number; cables?: number; custom?: boolean; sat?: number
  mine?: Mine
}
export type Preset = 'sites' | 'video' | 'mail' | 'games' | 'ai' | 'dns' | 'guard'
/** A small object that the player puts anywhere at once: one server, one rack or two racks. */
export interface Mine { preset: Preset; size: 0 | 1 | 2 /* one server, one rack, two racks */; link: 'land' | 'sat'; at: number; place: string; power: 'grid' | 'sun' }
export interface CableSeg { a: number; b: number; km: number; p: number[] }
export interface Cable { id: string; name: string; year: number; km: number; cap: number; owner: string; routed: number; segs: CableSeg[]; lands: string[]; custom?: boolean }
export interface WorldData { countries: Country[]; sites: Site[]; nodes: NetNode[]; cables: Cable[]; land: [number, number, number][]; sat: [number, number, number][] }

export type IncidentKind = 'anchor' | 'quake' | 'dig' | 'power' | 'heat' | 'fire' | 'flood' | 'bgp' | 'dns' | 'cert' | 'update' | 'ddos' | 'disk' | 'viral' | 'overload' | 'off' | AttackKind
export type AttackKind = 'ddos' | 'ransom' | 'hack' | 'theft' | 'hijack' | 'spoof' | 'phish' | 'botnet' | 'supply' | 'wiper' | 'brute' | 'insider'
/** What the player can do against an attack. */
export type Defence = 'repel' | 'isolate' | 'shield' | 'passwords' | 'restore' | 'trace'
/** What can be prepared in advance. */
export type Guard = 'filter' | 'copy' | 'patch' | 'twofa'
export type Frequency = 'off' | 'rare' | 'real' | 'often' | 'chaos'

/** Fixed totals of an incident. They never change after detection, so every screen and the notification show the same numbers. */
export interface Impact { people: number; devices: number; servers: number; by: [number, number][] /* country index, people */ }

/** One stage of a repair: `est` is what the crew expects, `ms` is how long it really takes, `why` explains a delay in simple words. */
export interface Stage { id: string; name: string; est: number; ms: number; why?: string }
export interface CrewRoute { kind: 'ship' | 'crew'; from: string; p: number[] /* lat, lon, ... */; km: number }

/** An attack by an invented group. Its whole course follows from these fields and from the moments when buttons were pressed, see attacks.ts. */
export interface Atk {
  group: number; d: [number, number, number, number] /* ms: suspicious activity, break-in, spreading, damage */; duty: number
  rush?: number /* in scenarios the crews are already on duty: answers and repairs take this share of the usual time */
  inf: { id: string; t: number /* ms of the attack's own course */ }[]; guard: Partial<Record<Guard, boolean>>
  acts: Partial<Record<Defence, number>>; rec: number /* ms to repair the damage */; mal: number /* hostile requests at the height, share of capacity */; loot: number /* records that can be stolen */
  me?: 1 /* started by the player, by hand or by a virus */; own?: import('../lab/types').Own /* orders of the player to an attack */; vir?: string /* the virus behind it */
}
/** All times are UTC ms of the device. The course of an incident follows from these fields alone. */
export interface Incident {
  id: string; kind: IncidentKind; target: string; seg: number /* cable segment or -1 */; r: number
  at: number; endAt?: number
  title: string; text: string; cause: string; place: string
  lat: number; lon: number
  impact: Impact
  start: number            // when the repair started, 0 = not yet
  stages: Stage[]; route: CrewRoute | null; method: string; crews: number
  duty: number             // the duty team starts the repair this long after detection if the player has not
  by: number; byMs: number; bk: number; dutyBy: number   // detour: when it was ordered, how long it takes, share of people it brings back, when the duty team orders it
  react: number; breact: number   // real ms the player needed to start the repair and the detour
  log: { t: number; text: string }[]; stage: number
  byPlayer?: boolean; byPlayerBy?: boolean; manual?: boolean; bg?: boolean; atk?: Atk
}
export interface PlannedIncident { id: string; at: number; kind: IncidentKind; target: string; seg: number; r: number; impact: Impact; atk?: Atk; text?: string; bk?: number /* fixed together with the impact, so that the notification and the game agree */ }
/** A button pressed in an Android notification while the game was closed (wall clock time). */
export interface NativeAction { id: string; at: number; act?: 'fix' | 'by' | 'repel' }

export interface NodeState {
  on: boolean; boost: number; cool: number; shield: number; redun: number; wear: number; sw: number; swPrev: number
  staff: number; gens: number; maint: boolean; racks: number; links: number; prio: number; bypass: boolean
  def?: Partial<Record<Guard, boolean>>; cut?: string[] /* halls, racks and servers switched off by hand: "3", "3.17", "3.17.5" */
}
export interface CableState { on: boolean; boost: number; shield: number; prio: number; bypass: boolean; wear: number }
export interface Rule { id: string; on: boolean; metric: 'load' | 'temp' | 'wear' | 'incident' | 'offline'; op: '>' | '<'; value: number; action: 'reroute' | 'cool' | 'boost' | 'maintain' | 'repair' | 'shield'; hits: number }

/** An article of one of the invented outlets. */
export interface Article { id: number; t: number; by: 0 | 1 | 2 | 3 /* serious, technical, local, yellow press */; phase: 'urgent' | 'detail' | 'repair' | 'back' | 'final' | 'info' | 'record' | 'calm' | 'mine'; h: string; x: string; story: string /* id of the incident, "" if there is none */; ent: string /* object, country or site to show on the globe */; lat: number; lon: number }
export interface Reply { who: string; t: number; x: string }
export type Tone = 'ask' | 'angry' | 'joke' | 'panic' | 'tip' | 'glad' | 'calm' | 'own'
/** A message of an invented person, or an answer of the player (`own`). */
export interface Post { id: number; t: number; who: string; c: number /* country index, -1 for the player */; x: string; tone: Tone; topic: string /* incident id, "a:site" or "" */; k: number /* how many likes it will get */; re: Reply[] }
export type Answer = 'known' | 'eta' | 'sorry' | 'fine' | 'silent'
export interface Vow { inc: string; at: number; until: number; name: string }
/** News, messages and the feelings of people. */
export interface Talk {
  press: Article[]; feed: Post[]; next: number; vows: Vow[]; said: Record<string, Partial<Record<Answer, number>>>; rec: { v: number; at: number }; calmAt: number; rng: number; arc: Record<string, { ph: string; next: number }> /* what was already told about an incident */
  mood: number[]; trust: number[] /* by country, 0..100 */; moodA: number[]; trustA: number[] /* by site */
}
export interface DayStat { d: number; n: number; fixed: number; lost: number /* person-minutes */; demand: number; peak: number }
export interface HistoryItem { id: string; kind: IncidentKind; target: string; title: string; cause: string; place: string; at: number; end: number; people: number; devices: number; servers: number; countries: [number, number][]; stars: number; byPlayer: boolean; method: string; repairMs: number /* start of repair to full recovery */; backMs: number /* detection to people back online */; react: number; lat: number; lon: number; bg?: boolean; log: { t: number; text: string }[]; curve: number[]; atk?: Atk; r?: number; mal?: number[]; loot?: number }
export interface Stats {
  since: number; total: number; fixed: number; auto: number; stars3: number; servedMin: number; demandMin: number
  lastBad: number; bestGap: number; biggest: { title: string; people: number; at: number } | null
  byKind: Record<string, number>; rep: Record<string, [n: number, repairMs: number, backMs: number]>; days: DayStat[]; spent: number; earned: number; built: number; fastest: number; regained: number; maxOnline: number
}
/** Work that takes time: upgrades, restarts, building. */
export interface Job { id: string; kind: 'level' | 'adjust' | 'restart' | 'service' | 'software' | 'guard' | 'bulk' | 'dc' | 'cable' | 'sats'; target: string; name: string; at: number; end: number; stages?: Stage[]; lat?: number; lon?: number; p?: number[]; data: Record<string, unknown> }
export interface ScenarioRun { id: string; step: number; from: number; left: number; score: number; done?: 'win' | 'lose'; stars?: number; peak: number; fixed: number; goal: number }

/** Something the player switched off by hand. Shares, not head counts: the effect follows the daily rhythm. */
export interface ManualOff { at: number; w: number /* 0..1, how much of the object is off */; servers: number; by: [number, number][] /* country index, share */; j: string /* its journal entry */; up?: { a: number; b: number; cut?: string[]; rel: number /* share of the switched-off part that comes back */ } /* being switched on again */ }
/** The event journal: the single source for every uptime figure. */
export interface JournalEntry {
  i: string; t: string /* target id */; k: IncidentKind; a: number; b: number /* 0 = still going on */; w: number; m?: 1 /* manual */
  eff: number /* severity integrated over time, ms */; h: number[] /* time, eff pairs at every change of course */; ws: number /* share of people online in the world */; c: [number, number][] /* country index, share */; p: number; n: string /* title */
  ap?: [number, number][] /* position of a site in APPS, share of its requests that failed */
}
export interface OldEntity { n: number; m: number; down: number; manual: number; longest: number; fixSum: number; days: Record<number, [number, number, number]> /* day -> ms down, ms manual, incidents */ }

export interface GameState {
  lab?: import('../lab/types').LabState /* viruses, own attacks and what they do to everyday life, since 1.5.0 */
  v: 1; seed: number; rng: number; time: number /* UTC of the device */; name: string
  nodes: Record<string, Partial<NodeState>>; cables: Record<string, Partial<CableState>>
  custom: { nodes: NetNode[]; cables: Cable[]; sites: Site[]; land: [number, number, number][]; sats: { id: string; name: string; at: number; n: number }[] }
  incidents: Incident[]; jobs: Job[]; offs: Record<string, ManualOff>; journal: JournalEntry[]; old: Record<string, OldEntity>
  load: number /* traffic multiplier */; worldEvents: boolean
  history: HistoryItem[]; queue: PlannedIncident[]; planEnd: number /* the queue is complete up to this moment */; nextId: number
  freq: Frequency; nextAt: number /* the next random incident */; nextAtk?: number /* the next random attack */; atkFreq?: Frequency; trust: number; stats: Stats; talk?: Talk; rules: Rule[]
  ach: Record<string, number>; fav: string[]; scenario: ScenarioRun | null; sandbox: boolean
  savedAt: number /* wall clock of the save */; planId: string
  intro: boolean
  /** Sites and functions broken by hand in chaos mode: "youtube" or "youtube:upload". Absent in saves of version 1.0. */
  breaks?: Record<string, { at: number; j: string; up?: { a: number; b: number } }>
  skew?: number /* how far the clock of the device had been turned by hand when the world was saved, see clock.ts */; traced?: Record<number, number> /* groups whose source was found */; rev?: number /* grows with every change of what is built */
  bells?: string[] /* favourite sites with their own notifications */
}
