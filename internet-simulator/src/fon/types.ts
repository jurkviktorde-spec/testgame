export type Rg = 'eu' | 'cis' | 'na' | 'la' | 'me' | 'af' | 'sa' | 'sea' | 'ea' | 'oc'
export interface Spec { scr: number /* inches */; hz: 60 | 90 | 120 | 144; chip: 1 | 2 | 3 | 4 | 5; ram: number; mem: number; cam: 1 | 2 | 3 | 4 | 5; bat: number /* mAh */; chg: number /* W */; mat: 0 | 1 | 2 /* plastic, aluminium, titanium */; ip: boolean; esim: boolean; fold: boolean; sup: number /* years of updates */ }
export interface Model {
  i: number; nm: string; sp: Spec; col: number[] /* colours on sale, see PAINT */; pr: number /* USD without local differences */
  from: number; at: number /* on sale since */; end?: number /* production stopped */; base: number /* firmware from the box */
  sold: number; back: number /* returned */; stock: number; fab: number /* phones a day */; auto: boolean /* the factory follows demand */; wait: number /* buyers in the queue */; got: number /* goods of the first days are ready */
  hw?: { k: HwKind; sh: number; when: number; seen?: number; fix?: number }
}
export type HwKind = 'swell' | 'screen' | 'cam' | 'port'
export type BugKind = 'drain' | 'heat' | 'wifi' | 'cam' | 'calls' | 'alarm' | 'lag' | 'touch' | 'bank' | 'boot'
export interface Bug { k: BugKind; sh: number /* share of phones it touches */; w: number /* how much of the way to its discovery is done */; when: number; at: number /* w is counted from here */; seen?: number; by?: number /* firmware that repairs it */ }
export type UpdKind = 'base' | 'os' | 'feat' | 'sec' | 'fix'
export interface Roll { p: number /* share of phones that are offered the update */; at: number; hold?: 1 }
export interface Upd {
  i: number; nm: string; v: [number, number, number]; k: UpdKind; from: number; at: number /* the build and its test are ready */; test: number /* hours */; adds: string[]; fixes: BugKind[]; mb: number; mods: number[]; bugs: Bug[]
  roll: Record<string, Roll>; out: number /* first rollout */; stage: number /* automatic steps: number of the step, -1 = by hand */; next: number; guard: boolean; off?: number /* withdrawn */; push?: number /* reminder until */; go?: string[] /* starts by itself in these countries */; only?: number /* a return: only for phones with this firmware */; sec: number /* level of protection */; slow?: 1 /* goes by steps */; over?: number /* a repair of this firmware: its phones are first */; patch?: number /* a security patch that keeps the version */
}
export interface Cfg { v: number; was: number; at: number }
export type Part = 'price' | 'bat' | 'cam' | 'fast' | 'upd' | 'rel' | 'soft'
export interface Land { seen?: 1; 
  cc: string; at: number; fleet: Record<number, Record<number, number>> /* model -> firmware -> phones in use */; aw: number /* how many know the brand, 0..1 */; rep: number /* 0..100 */
  stars: number; parts: Record<Part, number>; compl: number; cfg: Record<string, Cfg>; ads: 0 | 1 | 2 | 3; shops: boolean; ops: boolean /* sold by operators */; k: number /* price against the common one */; promo: { off: number; till: number } | null
  gain: number; lost: number; day: number /* sales a day now */; shut?: 1 /* not sold any more */
}
export type CrisisKind = 'bug' | 'cloud' | 'fab' | 'vuln' | 'hw' | 'ota'
export interface Crisis { i: string; k: CrisisKind; at: number; nm: string; why: string; people: number; devices: number; cc: string[]; u?: number; m?: number; b?: BugKind; start: number; duty: number; stages: { n: string; ms: number }[]; mine?: boolean; end?: number }
export interface Review { i: number; t: number; cc: string; who: string; m: number; st: number; x: string; k: Part; u: number; up: number; ans?: string }
export interface Ev { t: number; x: string; k: 'price' | 'upd' | 'fault' | 'model' | 'ad' | 'rival' | 'info' | 'cfg' }
export interface Rival { nm: string; k: number /* strength against the start */; next: number; hot: number /* fresh phone until */; bad: number }
export interface FonState {
  v: 1; on: boolean; nm: string; col: string; sign: number; os: string; hq: string; at: number; t: number; rng: number; next: number; real: boolean; mods: Model[]; upds: Upd[]; lands: Land[]
  svc: number /* service centres */; agents: number; auto: boolean; fixq: number /* phones waiting for repair */; calls: number; gone: number; inc: number; out: number; capex: number; reps: number; auth: boolean /* releases patches by itself */
  crises: Crisis[]; plan: Crisis[]; past: Crisis[]; nextC: number; rev: Review[]; dist: number[] /* number of 1..5 star marks */; ev: Ev[]; rivals: Rival[]; paint: number[] /* sold by colour */
  h5: { t: number; v: number[] }[]; h1: { t: number; v: number[] }[]; hd: { t: number; v: number[] }[]; cut: { t: number; v: Record<string, number> }[]; sold0?: number; curve: Record<number, { t: number; v: number }[]> /* share of phones with the update */
}
