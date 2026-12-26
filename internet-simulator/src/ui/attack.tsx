import { Bot, Bug, Check, Eraser, UserRoundCog, CircleDot, DatabaseBackup, Fingerprint, KeyRound, Mail, Route, Search, Shield, ShieldAlert, ShieldCheck, Share2, Skull, UserX, Waves, Package, BookOpen, Unplug, MapPin, HeartHandshake, RefreshCw } from 'lucide-preact'
import { useMemo, useState } from 'preact/hooks'
import { feel, live, nav, sfx, sim, toast } from '../app/client'
import { use } from '../app/store'
import { ATK, ATTACKS, DEFENCE_NAME, GROUPS, THREAT, threat } from '../sim/attacks'
import { big, duration, int, pct, plural } from '../sim/format'
import { MIN } from '../sim/repair'
import { roughly } from '../sim/notify'
import type { AttackKind, Defence, Guard, HistoryItem, Incident } from '../sim/types'
import { Chart } from './chart'
import { Btn, Fact, gameNow, Head, nameOf, Num, objRow, Row, Section, useAsk, useTick, type IconT } from './kit'
import { shareCard } from './share'
import { Log, SiteHits, Stars } from './incident'
import { Reply, Said } from './talk'
import { CostNote } from './lab/kit'
import { Orders } from './lab/attack'
import { toLab } from './lab/state'
import { whenText } from './words'

const about = (ms: number) => duration(roughly(ms)), records = (n: number) => `${big(n)} ${plural(n >= 1e5 ? 5 : n, 'запись', 'записи', 'записей')}`
export const ATK_ICON: Record<AttackKind, IconT> = { ddos: Waves, ransom: Skull, hack: UserX, theft: Fingerprint, hijack: Route, spoof: BookOpen, phish: Mail, botnet: Bot, supply: Package, wiper: Eraser, brute: KeyRound, insider: UserRoundCog }
const ACT_ICON: Record<Defence, IconT> = { repel: ShieldAlert, isolate: Unplug, shield: Shield, passwords: KeyRound, restore: DatabaseBackup, trace: Search }
const GUARD_ICON: Record<Guard, IconT> = { filter: Waves, copy: DatabaseBackup, patch: RefreshCw, twofa: KeyRound }
/** How serious an attack is, as five steps and a word. */
export const Threat = ({ people }: { people: number }) => { const n = threat(people); return <div class={`threat t${n}`} role="img" aria-label={`Уровень угрозы ${n} из 5`}><span>Угроза {THREAT[n]}</span><i>{[1, 2, 3, 4, 5].map(k => <u key={k} class={k <= n ? 'on' : ''} />)}</i></div> }
const MAL = '#D55181', HARM = '#C98500'

export function AtkLive({ i }: { i: Incident }) {
  useTick(500); const a = useAsk(() => sim.atk(i.id), [i.id, i.log.length], 700), now = gameNow(), def = ATK[i.kind as AttackKind]
  const curve = useMemo(() => { if (!a) return []; const p = (v: number[]) => v.map((x, k) => ({ t: a.from + ((a.to - a.from) * k) / Math.max(1, v.length - 1), v: x })); return [{ name: 'Вредоносные запросы', color: MAL, p: p(a.curve.mal) }, { name: 'Ущерб', color: HARM, p: p(a.curve.harm) }] }, [a])
  if (!a) return <><Head icon={ShieldAlert} title={i.title} tone="bad" /><div class="body"><div class="skeleton" /></div></>
  const act = (d: Defence) => { sfx(d === 'isolate' ? 'off' : 'fix'); feel('heavy'); void sim.defend(i.id, d) }, people = i.impact.people * a.harm, main = a.acts.find(x => x.id === 'repel') ?? a.acts[0], own = a.own, best = main.no || main.at ? a.acts.find(x => !x.no && !x.at && x.id !== 'trace' && x.id !== 'isolate') : main
  return <>
    <Head icon={ATK_ICON[i.kind as AttackKind]} title={i.title} sub={i.cause} tone={i.start ? 'warn' : 'bad'} />
    <div class="body">
      <Threat people={i.impact.people} />{a.vir && <Row icon={Bug} title="Это сделал вирус" sub="Пока он жив, может прийти снова" onClick={() => toLab('vir', a.vir)} />}
      <div class="facts three"><Fact name="Людей задето" v={<Num v={people} f={big} />} note={`может дойти до ${big(i.impact.people)}`} tone={a.harm > 0.3 ? 'bad' : ''} />{a.infected.length ? <Fact name="Узлов заражено" v={int(1 + a.infected.filter(x => x.on).length)} note="вместе с целью" /> : <Fact name="Устройств" v={<Num v={i.impact.devices * a.harm} f={big} />} note="телефоны, компьютеры, телевизоры" />}<Fact name={a.lootMax ? 'Украдено' : 'Мусор'} v={a.lootMax ? <Num v={a.loot} f={big} /> : pct(a.mal)} note={a.lootMax ? 'записей' : 'от мощности узла'} tone={a.loot ? 'bad' : ''} /></div>
      <ol class="stages atk">{a.stages.map((s, k) => <li key={s.name} class={a.stage > k ? (s.at ? 'done' : 'skip') : a.stage === k ? 'now' : ''}>{a.stage > k && s.at ? <Check size={16} /> : <CircleDot size={16} />}<span>{s.name}{a.stage === k && <em>{s.text}</em>}</span><small>{s.at ? whenText(s.at, now) : a.stage > k ? 'не успела' : ''}</small></li>)}</ol>
      {!own && !i.start && a.next > now && a.stage < 3 && <p class="why">Следующий этап примерно через {about(Math.max(MIN, a.next - now))}. Чем раньше вы ответите, тем меньше ущерб.</p>}
      {own ? <p class="lead">{a.over ? 'Вас выгнали. Испорченное чинят без вас.' : `Если ничего не менять, вас выгонят примерно через ${about(Math.max(MIN, a.overAt - now))}.`}</p> : i.start ? <p class="lead">{a.over ? (a.heal ? `Чужих выгнали. Восстановление закончится примерно через ${about(Math.max(MIN, a.end - now))}.` : 'Атака отбита, всё приходит в норму.') : `Чужих выгоним примерно через ${about(Math.max(MIN, a.overAt - now))}${a.end - a.overAt > 30 * MIN ? `, восстановление займёт ещё ${about(a.end - a.overAt)}` : ''}.`}</p> : <p class="note">Если вас нет, примерно через {about(Math.max(MIN, i.at + i.duty - now))} за дело возьмётся дежурная команда, но позже и медленнее.</p>}
      {own ? <Orders id={i.id} own={own} over={a.over} now={now} from={i.at} /> : <Section title="Что сделать"><div class="acts">{a.acts.map(x => <Btn key={x.id} icon={x.at ? Check : ACT_ICON[x.id]} class={x.at ? 'done' : ''} disabled={!!x.at || !!x.no} sound={false} hint={x.at ? `Приказ отдан в ${whenText(x.at, now)}` : x.no || x.hint} onClick={() => act(x.id)}>{x.name}</Btn>)}</div></Section>}
      <CostNote id={i.id} />
      <Section title="Поток и ущерб"><Chart label="Вредоносные запросы и ущерб, доля от наибольшего" lines={curve} from={a.from} to={a.to} f={v => pct(v)} h={130} min={0} max={1} live /></Section>
      <Section title="Цель">{objRow(i.target)}{own ? <Row icon={Fingerprint} title="Источник: это вы" sub={own.caught ? 'Защитники вышли на ваш след' : 'Защитники пока не знают'} /> : a.group ? <Row icon={Fingerprint} title={`Источник: «${a.group}»`} sub="Группа выдумана игрой. Она затихнет на две недели" /> : a.tracing ? <Row icon={Search} title="Ищем источник" sub={`Ответ будет примерно через ${about(Math.max(MIN, a.tracing - now))}`} /> : <Row icon={Fingerprint} title="Источник неизвестен" sub="Нажмите «Найти источник»" />}{a.guard.length > 0 && <p class="note">Помогла подготовка: {a.guard.join(', ').toLowerCase()}.</p>}</Section>
      {!!a.infected.length && <Section title="Заражённые соседи" end={a.infected.filter(x => x.on).length || 'все чисты'}>{a.infected.map(x => objRow(x.id, x.on ? <span class="bad">заражён</span> : <span class="ok">чист</span>))}</Section>}
      <SiteHits id={i.id} />
      <Said topic={i.id} /><Reply id={i.id} />
      <Log log={i.log} now={now} />
      <p class="note">Это игра: атака выдумана, наружу ничего не отправляется. {def.name} показана только этапами и кнопками.</p>
    </div>
    <footer class="foot">{best && !own ? <Btn id="repel" icon={ACT_ICON[best.id]} tone="main" class="big" sound={false} onClick={() => act(best.id)}>{best.name}</Btn> : <Btn icon={MapPin} class="big" onClick={nav.close}>Смотреть на глобусе</Btn>}</footer>
  </>
}
/** The end of an attack: what happened, in order, and what it cost. */
export function AtkReport({ h }: { h: HistoryItem }) {
  const a = h.atk!, lines = useMemo(() => { const p = (v: number[]) => v.map((x, k) => ({ t: h.at + ((h.end - h.at) * k) / Math.max(1, v.length - 1), v: x })); return [{ name: 'Вредоносные запросы', color: MAL, p: p(h.mal ?? []) }, { name: 'Ущерб', color: HARM, p: p(h.curve.map(v => 1 - v)) }] }, [h])
  const acts = Object.keys(a.acts) as Defence[], mine = !!a.own, found = !!a.acts.trace && !a.me, sites = useAsk(() => sim.entrySites(h.id), [h.id])
  return <>
    <Head icon={ShieldCheck} title={mine ? 'Ваша атака закончилась' : h.byPlayer ? 'Отбились!' : 'Атака закончилась'} sub={h.title} tone="ok" />
    <div class="body">
      {mine ? <p class="lead">{h.people >= 1e6 ? 'Удар заметил весь мир.' : h.people >= 1e4 ? 'Удар получился заметным.' : 'Почти никто ничего не заметил. Попробуйте цель побольше.'} {a.own!.caught ? 'Защитники нашли ваш след, в следующий раз ответят быстрее.' : 'Ваш след не нашли.'}</p> : <div class="result"><Stars n={h.stars} /><p>{h.stars === 3 ? 'Атаку остановили в самом начале. Почти никто ничего не заметил.' : h.stars === 2 ? 'Успели до самого большого ущерба.' : h.byPlayer ? 'Отбились, но поздно. Чем раньше ответ, тем меньше ущерб.' : 'Справились без вас, но ущерб вышел большим.'}</p></div>}
      <Threat people={h.people} />
      <div class="facts two"><Fact name="Людей задело" v={<Num v={h.people} f={big} ms={1200} />} note="в худший момент" /><Fact name="Устройств" v={big(h.devices)} /><Fact name="Серверов" v={big(h.servers)} />{a.inf.length > 0 && <Fact name="Узлов заражено" v={int(1 + a.inf.filter(x => h.log.some(l => l.text.endsWith(': ' + nameOf(x.id)))).length)} />}<Fact name="Длилась" v={duration(Math.round((h.end - h.at) / MIN) * MIN)} /><Fact name="Украдено" v={h.loot ? records(h.loot) : 'ничего'} tone={h.loot ? 'bad' : ''} /></div>
      <Section title="Поток и ущерб"><Chart label="Вредоносные запросы и ущерб" lines={lines} from={h.at} to={h.end} f={v => pct(v)} h={130} min={0} max={1} /></Section>
      <Section title="Цель">{objRow(h.target)}{a.vir && <Row icon={Bug} title="Это сделал вирус" onClick={() => toLab('vir', a.vir)} />}<Row icon={Fingerprint} title={a.me ? 'Источник: это вы' : found ? `Источник: «${GROUPS[a.group]}»` : 'Источник не нашли'} sub={mine ? (a.own!.caught ? 'Защитники нашли след' : 'Никто не догадался') : a.me ? 'Удар нанёс ваш вирус' : found ? 'Группа выдумана игрой' : 'В следующий раз нажмите «Найти источник»'} /></Section>
      <CostNote id={h.id} />
      {!!sites?.length && <Section title="Пострадавшие сайты">{sites.slice(0, 6).map(s => objRow(s.id, undefined, `не открывался у ${pct(s.e, s.e < 0.01 ? 1 : 0)} людей`))}</Section>}
      {!!h.countries.length && <Section title="Больше всего задело">{h.countries.slice(0, 5).map(([c, p]) => <Row key={c} title={live.v.w.data.countries[c].name} end={big(p)} />)}</Section>}
      <Log log={h.log} now={h.end} />{!!acts.length && <p class="note">Что помогло: {acts.map(k => DEFENCE_NAME[k].toLowerCase()).join(', ')}.</p>}
      <Said topic={h.id} />
      {!mine && live.v.w.node(h.target) && <Guards id={h.target} />}
    </div>
    <footer class="foot two"><Btn icon={Share2} onClick={() => void shareCard(h)}>Поделиться</Btn><Btn icon={HeartHandshake} tone="main" class="big" onClick={nav.close}>Отлично</Btn></footer>
  </>
}
/** Protection prepared in advance, for one object or for all objects of a company or a country. */
export function Guards({ id }: { id: string }) {
  const [v, bump] = useState(0), g = useAsk(() => sim.guards(id), [id, v], 1500); useTick(1000); if (!g || !g.n) return null; const now = gameNow(), one = g.n === 1
  const set = (k: Guard) => { sfx('build'); void sim.group(id).then(ids => sim.protect(one ? [id] : ids.filter(x => live.v.w.node(x)), k)).then(() => bump(x => x + 1)) }
  return <Section title="Защита от атак" end={g.near ? `рядом щит, −${pct(g.near)}` : undefined}><div class="guards">{g.list.map(x => { const all = x.on >= g.n, I = GUARD_ICON[x.id]; return <button type="button" key={x.id} class={all ? 'on' : ''} disabled={all || x.job > now} onClick={() => { feel('tap'); set(x.id) }}><I size={22} /><b>{x.name}</b><small>{all ? 'Включено' : x.job > now ? `Готово через ${about(x.job - now)}` : !one && x.on ? `Есть у ${x.on} из ${g.n}` : x.text}</small></button> })}</div><p class="note">Защита снижает риск и ущерб, но не до нуля.</p></Section>
}
/** Training attacks: any kind on any object. */
export function Train({ id }: { id?: string }) {
  const [at, setAt] = useState(id ?? ''), v = useAsk(() => (at ? sim.victim(at) : Promise.resolve(null)), [at]), fav = use(live, x => x.slow?.fav) ?? [], own = live.v.w.nodes.filter(n => n.mine).slice(0, 4).map(n => n.id)
  const ideas = [...new Set([...own, ...fav.filter(x => x !== 'world' && !x.startsWith('s:')), 'cloud:aws:us-east-1', 'ix:ix:de-cix-frankfurt', 'a:youtube', 'a:outlook', 'p:cloudflare', 'c:DE', 'dns:l:home'])].filter(x => x !== at).slice(0, 9)
  const go = (k: AttackKind) => { if (!at) { toast('Сначала выберите цель', 'info'); return } feel('alarm'); void sim.attack(k, at).then(i => { if (i) nav.root({ k: 'inc', id: i }); else toast('Здесь атаковать нечего', 'info') }) }
  return <><Head icon={ShieldAlert} title="Учебная атака" sub="Проверьте защиту на любом объекте" /><div class="body">
    <Section title="Цель">{at ? <Row icon={MapPin} title={nameOf(at)} sub={v ? (v.busy ? 'Здесь уже что-то случилось, выберите другую цель' : v.id !== at ? `Удар придётся на ${v.name}` : 'Выбрана') : 'Ищем подходящий объект'} end="Сменить" go={false} onClick={() => setAt('')} /> : <><p class="note">Выберите из списка или найдите свою цель поиском: на экране объекта есть кнопка «Учебная атака».</p>{ideas.map(x => objRow(x, undefined, undefined, () => setAt(x)))}</>}</Section>
    <Section title="Вид атаки"><div class="chaos">{ATTACKS.map(k => { const I = ATK_ICON[k]; return <button type="button" key={k} disabled={!at || !v || v.busy} onClick={() => go(k)}><b><I size={18} /> {ATK[k].name}</b><small>{ATK[k].texts[3]}</small></button> })}</div></Section>
    {at && live.v.w.node(at) && <Guards id={at} />}
  </div></>
}
