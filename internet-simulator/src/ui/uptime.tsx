import { Activity, ChartLine, ListOrdered, Plus, RotateCcw, X } from 'lucide-preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { live, nav, sim, ui } from '../app/client'
import { use } from '../app/store'
import { big, duration, pct, plural, uptimePct } from '../sim/format'
import { secs } from '../sim/apps'
import { MIN } from '../sim/repair'
import { Chart, SERIES } from './chart'
import { tbps } from './hud'
import { Btn, Empty, Fact, gameNow, Head, kindOf, nameOf, Num, objRow, Section, Seg, TYPE_ICON, useAsk } from './kit'
import { whenText } from './words'

const H = 3600000, D = 24 * H, SPANS: [number, string][] = [[H, 'Час'], [D, '24 ч'], [7 * D, '7 дн.'], [30 * D, '30 дн.'], [90 * D, '90 дн.'], [365 * D, 'Год'], [0, 'Всё']]
const rough = (ms: number) => duration(ms > 2 * D ? Math.round(ms / H) * H : Math.round(ms / MIN) * MIN)
type M = { id: string; name: string; f: (v: number) => string; m: number; k: (v: number) => number; max?: number; min0?: number }
function metrics(id: string): M[] {
  const kind = kindOf(id), up: M = { id: 'up', name: 'Uptime', f: v => uptimePct(v), m: -1, k: v => v, max: 1, min0: 0.99 }, P = (v: number) => pct(Math.max(0, v)), one = (v: number) => v
  if (id === 'world') return [up, { id: 'load', name: 'Нагрузка', f: P, m: 4, k: one, max: 1 }, { id: 'users', name: 'Люди', f: big, m: 0, k: one }, { id: 'traffic', name: 'Трафик', f: tbps, m: 2, k: one }, { id: 'lat', name: 'Задержка', f: v => `${Math.round(v)} мс`, m: 3, k: one }]
  const load: M = { id: 'load', name: kind === 'cable' ? 'Занято' : 'Нагрузка', f: P, m: 0, k: one, max: 1 }
  if (kind === 'cable') return [up, load, { id: 'traffic', name: 'Трафик', f: P, m: 2, k: one }, { id: 'lat', name: 'Задержка', f: v => `${v.toFixed(1).replace('.', ',')} мс`, m: 1, k: one }]
  const users: M = { id: 'users', name: 'Люди', f: P, m: 2, k: one }
  if (kind === 'site') return [up, { id: 'open', name: 'Время открытия', f: v => secs(v / 1000), m: 1, k: one }, { id: 'err', name: 'Ошибки', f: v => pct(v, 1), m: 0, k: one }, users]
  if (kind === 'country') return [up, load, users, { id: 'lat', name: 'Задержка', f: v => `${Math.round(v)} мс`, m: 1, k: one }]
  if (kind === 'service') return [up, load, users, { id: 'health', name: 'Доступность', f: P, m: 1, k: v => v / 1000, max: 1 }]
  return [up, load, users, { id: 'temp', name: 'Температура', f: v => `${v.toFixed(1).replace('.', ',')}°`, m: 1, k: one, min0: 15 }]
}
const NOTE: Record<string, string> = { users: 'Доля от обычного вечернего пика', traffic: 'Доля от пропускной способности кабеля' }
export function Uptime({ id }: { id: string }) {
  const [span, setSpan] = useState(D), [mi, setM] = useState('up'), [win, setWin] = useState<[number, number] | null>(null), [bar, setBar] = useState(-1), [manual, setManual] = useState(true), cmp = use(ui, u => u.compare), extra = cmp.filter(x => x !== id).slice(0, 3), ids = [id, ...extra], list = metrics(id), m = list.find(x => x.id === mi) ?? list[0]
  useEffect(() => { setWin(null); setBar(-1) }, [span, id])
  const u = useAsk(() => sim.uptime(id, span, 48), [id, span], 2500), age = Math.max(60000, u ? u.stats.to - u.since : D), len = win ? win[1] - win[0] : Math.min(span || Infinity, Math.ceil(age / 60000) * 60000), end = win ? win[1] : 0, days = useAsk(() => sim.uptime(id, 0, 1), [id], 5000)
  const comparable = extra.length > 0 && (m.id === 'up' || extra.every(x => metrics(x).find(y => y.id === m.id)?.m === m.m))
  const s = useAsk(() => { const l = extra.length && comparable ? ids : [id]; return m.m < 0 ? sim.uptimeSeries(l, len, end) : sim.series(l, m.m, len, end) }, [id, m.id, len, end, extra.join()], win ? 0 : 2500), marks = useAsk(() => sim.marks(id, (s?.from ?? 0)), [id, s?.from === undefined, len, end], 4000)
  const lines = useMemo(() => (s?.lines ?? []).map((l, i) => ({ name: nameOf(l.id), color: SERIES[i], p: l.p.map(p => ({ t: p.t, v: m.k(p.v) })) })), [s, m.id]), any = lines.some(l => l.p.length > 1), st = u?.stats, b = bar >= 0 ? u?.bars[bar] : null, v = st ? (manual ? st.uptime : st.uptimeAuto) : 1, now = gameNow()
  const go = (a: number, z: number) => { const now = gameNow(), since = Math.max(0, (s?.since ?? 0) - H), l = z - a; if (z > now) { z = now; a = z - l } if (a < since && l < now - since) { a = since; z = a + l } setWin([a, z]) }
  return <><Head icon={TYPE_ICON[kindOf(id)]} title={nameOf(id)} sub="Uptime и графики" /><div class="body">
    {st && <div class="up"><Num v={v} f={uptimePct} class={`numeral huge ${v < 0.99 ? 'bad' : v < 0.999 ? 'warn' : ''}`} /><div><b>{st.status === 'ok' ? 'Работает' : st.status === 'off' ? 'Выключено вами' : st.status === 'down' ? 'Не работает' : 'С перебоями'}</b><small>{st.status === 'ok' ? `без сбоев уже ${rough(Math.max(MIN, st.running))}` : 'прямо сейчас'}</small></div></div>}
    <Seg label="Что считать" items={[['a', 'Uptime'], ['b', 'Без ручных отключений']]} v={manual ? 'a' : 'b'} on={x => setManual(x === 'a')} /><Seg label="Период" items={SPANS} v={span} on={setSpan} />
    {u && <><div class="strip">{u.bars.map((x, i) => { const y = manual ? x.up : x.auto; return <button type="button" key={i} aria-label={`${whenText(x.a, now)}: ${y < 0 ? 'нет данных' : uptimePct(y)}`} class={`${y < 0 ? 'none' : x.list.some(l => l.m) && manual && x.up < x.auto ? 'manual' : y < 0.9 ? 'bad' : y < 0.999 ? 'warn' : ''} ${bar === i ? 'on' : ''}`} onClick={() => setBar(bar === i ? -1 : i)}><i /></button> })}</div><div class="strip-t"><span>{span ? `${rough(span)} назад` : 'начало'}</span><span>сейчас</span></div></>}
    {b && <div class="picked"><b>{whenText(b.a, now)} – {whenText(b.b, now)}</b><span>{b.up < 0 ? 'Мир ещё не существовал' : uptimePct(manual ? b.up : b.auto)}</span>{b.up >= 0 && !b.list.length && <small>Сбоев не было</small>}{b.list.filter(x => manual || !x.m).map(x => <button type="button" key={x.i} class={x.m ? 'manual' : ''} disabled={x.m} onClick={() => nav.open({ k: 'inc', id: x.i })}>{x.n}<small>{whenText(x.a, now)} – {x.b ? whenText(x.b, now) : 'сейчас'}</small></button>)}</div>}
    {st && <div class="facts two"><Fact name="Сбоев" v={st.n} note={st.manual ? `и ${st.manual} ${plural(st.manual, 'отключение', 'отключения', 'отключений')} вручную` : undefined} /><Fact name="Не работало" v={(manual ? st.down : st.downAuto) < 1000 ? '0 мин' : rough(Math.max(MIN, manual ? st.down : st.downAuto))} /><Fact name="Средний ремонт" v={st.mttr ? rough(st.mttr) : 'нет'} /><Fact name="Самый долгий сбой" v={st.longest ? rough(st.longest) : 'нет'} /></div>}
    <Section title="График" end={win ? <button type="button" class="link" onClick={() => setWin(null)}><RotateCcw size={15} /> к текущему времени</button> : undefined}><Seg label="Показатель" items={list.map(x => [x.id, x.name])} v={m.id} on={x => setM(x)} />
      {s && any ? <Chart key={m.id + id} label={`${m.name}: ${nameOf(id)}`} lines={lines} from={s.from} to={s.to} f={m.f} max={m.max} min0={m.min0} marks={(marks ?? []).filter(x => manual || !x.m)} onWindow={go} h={190} live={!win} /> : <div class="chart-wait">{s ? 'Здесь ещё мало данных. График появится, когда мир поработает подольше.' : 'Строим график…'}</div>}
      <p class="note">{NOTE[m.id] && !(id === 'world') ? NOTE[m.id] + '. ' : ''}Двигайте пальцем, приближайте двумя, коснитесь для точного значения. Красным отмечены сбои, фиолетовым ваши отключения.</p>{extra.length > 0 && !comparable && <p class="note">Этот показатель есть не у всех выбранных объектов, поэтому показан один.</p>}</Section>
    <Section title="Сравнить" end={`${ids.length} из 4`}><div class="tags">{ids.map((x, i) => <span key={x}><i style={{ background: SERIES[i] }} />{nameOf(x)}{i > 0 && <button type="button" aria-label={`Убрать ${nameOf(x)}`} onClick={() => ui.set({ compare: cmp.filter(y => y !== x) })}><X size={16} /></button>}</span>)}</div>{ids.length < 4 && <Btn icon={Plus} onClick={() => nav.open({ k: 'search', pick: 'compare' })}>Добавить объект</Btn>}</Section>
    {days && span !== 0 && <p class="note">За всё время: {uptimePct(days.stats.uptime)}, без ручных отключений {uptimePct(days.stats.uptimeAuto)}.</p>}
  </div><footer class="foot"><Btn icon={ListOrdered} tone="main" class="big" onClick={() => nav.open({ k: 'ratings' })}>Рейтинг надёжности</Btn></footer></>
}
type RK = 'sites' | 'nodes' | 'cables' | 'providers' | 'countries' | 'services'
export function Ratings() {
  const [k, set] = useState<RK>('nodes'), r = useAsk(() => sim.ranking(k), [k], 10000); use(live, v => v.w)
  const row = (x: { id: string; up: number; n: number }) => objRow(x.id, uptimePct(x.up), x.n ? `${x.n} ${plural(x.n, 'сбой', 'сбоя', 'сбоев')}` : 'ни одного сбоя', () => nav.open({ k: 'uptime', id: x.id }))
  return <><Head icon={ChartLine} title="Рейтинг надёжности" sub="За всё время этого мира" /><div class="body"><Seg label="Что сравнить" items={[['nodes', 'Узлы'], ['cables', 'Кабели'], ['providers', 'Компании'], ['countries', 'Страны'], ['sites', 'Сайты'], ['services', 'Виды сервисов']]} v={k} on={set} />
    {r && <><Section title="Чаще всего подводят">{r.worst.length ? r.worst.map(row) : <Empty icon={Activity}>Пока ничего не ломалось.</Empty>}</Section><Section title="Самые надёжные" end={`${r.perfect} из ${r.total} без единого сбоя`}>{r.best.map(row)}</Section></>}</div></>
}
