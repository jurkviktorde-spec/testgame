import { Banknote, ChartArea, CircleHelp, HeartPulse, ListOrdered, ReceiptText, ShieldCheck } from 'lucide-preact'
import { useMemo, useState } from 'preact/hooks'
import { feel, live, nav, sim } from '../../app/client'
import { SEC, SECS } from '../../lab/data'
import type { Sec } from '../../lab/types'
import { duration, pct } from '../../sim/format'
import { Chart, Spark } from '../chart'
import { Btn, Empty, gameNow, Head, Num, Row, Section, Seg, useAsk } from '../kit'
import { whenText } from '../words'
import { Bars, C5, CAUSE_ICON, CauseCard, SEC_ICON, SPANS, Stack, Tile, tone, units, usd } from './kit'
import { go, openCause, paint } from './state'

type LossData = Awaited<ReturnType<typeof sim.labLoss>>
/** The four most expensive sectors have their own colour, the others are shown together. */
function parts(d: LossData | null) {
  if (!d || d.all.length < 2) return []; const sum = d.lines.map(l => ({ l, v: l.p.reduce((a, p) => a + p.v, 0) })).sort((a, b) => b.v - a.v), own = d.direct.some(p => p.v > 1), top = sum.slice(0, own ? 3 : 4).filter(x => x.v > 0), rest = d.all.map((p, i) => ({ t: p.t, v: Math.max(0, p.v - top.reduce((a, x) => a + (x.l.p[i]?.v ?? 0), 0) - (own ? d.direct[i]?.v ?? 0 : 0)) })), out = [...(rest.some(p => p.v > 1) ? [{ name: 'Остальное', color: C5[4], p: rest }] : []), ...(own ? [{ name: 'Ремонт устройств и кражи', color: C5[3], p: d.direct }] : []), ...top.map((x, k) => ({ name: x.l.n, color: C5[k], p: x.l.p })).reverse()]; return out
}
export function Life() {
  const [span, setSpan] = useState(86400000), d = useAsk(() => sim.labLife(), [], 1500), g = useAsk(() => sim.labLoss(span), [span], 4000), first = useAsk(() => sim.labFirst(), [], 2000), areas = useMemo(() => parts(g), [g]); if (!d) return <><Head icon={HeartPulse} title="Последствия для жизни" /><div class="body"><div class="skeleton" /></div></>
  const calm = d.now < 5e5, list = [...d.secs].sort((a, b) => b.usd - a.usd)
  return <><Head icon={HeartPulse} title="Последствия для жизни" sub={calm ? 'Почти всё работает как обычно' : 'Во что обходятся поломки людям'} tone={calm ? 'ok' : 'bad'} /><div class="body">
    <div class="metric-n"><Num class="numeral" v={d.now} f={usd} /><small>теряется каждый час<br />{usd(d.usd)} за всё время</small></div>
    {areas.length > 0 ? <Stack label="Ущерб по сферам" areas={areas} from={Math.max(g!.from, g!.since)} to={g!.to} f={v => `${usd(v)}`} marks={g!.marks} /> : <p class="note">График появится через минуту.</p>}<Seg label="Период" items={SPANS} v={span} on={setSpan} />
    {!!first?.length && first[0].usd > 1e4 && <Section title="Что чинить первым" end={first.length > 3 ? <button type="button" class="link" onClick={() => go('first')}>все {first.length}</button> : 'дороже всего'}>{first.slice(0, 3).map((c, k) => <CauseCard key={c.i} c={c} n={k + 1} />)}</Section>}
    <Section title="Чем живут люди" end="сколько работает"><div class="secs">{list.map(s => { const I = SEC_ICON[s.s]; return <div key={s.s}><button type="button" onClick={() => { feel('tap'); go('sec', { id: s.s }) }}><I size={22} /><span class="grow"><b>{SEC[s.s].n}</b><small>{s.usd > 1000 ? `${SEC[s.s].done}: ${units(s.s, s.u)} в час` : 'Как обычно'}</small></span><Spark v={s.spark.map(p => p.v)} color="#C98500" h={24} /><em class={tone(s.h)}>{s.h > 0.9995 ? '100%' : `${(s.h * 100).toFixed(s.h > 0.9 ? 1 : 0).replace('.', ',')}%`}</em><i><u class={tone(s.h)} style={{ transform: `scaleX(${s.h})` }} /></i></button></div> })}</div></Section>
    <Row icon={ReceiptText} title="Счёт за поломки" sub="Что обошлось дороже всего за всё время" onClick={() => go('bills')} /><Row icon={ChartArea} title="Ущерб подробно" sub="Каждая сфера отдельной линией" onClick={() => go('loss')} /><Row icon={CircleHelp} title="Как это считается" onClick={() => go('how')} /></div></>
}
export function Sector({ s }: { s: Sec }) {
  const [span, setSpan] = useState(86400000), d = useAsk(() => sim.labSector(s), [s], 1500), g = useAsk(() => sim.labLoss(span, s), [s, span], 4000), line = useMemo(() => (g?.lines[0] ? [{ name: 'Ущерб', color: '#C98500', p: g.lines[0].p }] : []), [g]), D = SEC[s], C = live.v.w.data.countries; if (!d) return <><Head icon={SEC_ICON[s]} title={D.n} /><div class="body"><div class="skeleton" /></div></>
  return <><Head icon={SEC_ICON[s]} title={D.n} sub={D.x} tone={d.h < 0.97 ? 'bad' : ''} /><div class="body">
    <div class="metric-n"><b class={`numeral ${tone(d.h)}`}>{(d.h * 100).toFixed(d.h > 0.9 ? 1 : 0).replace('.', ',')}%</b><small>работает во всём мире{d.h < 0.97 && <><br />{D.bad}</>}</small></div>
    <div class="tilesq"><Tile n="Потери" v={usd(d.usd)} note="в час" tone={d.usd > 1e7 ? 'bad' : ''} /><Tile n={`Сейчас ${D.done}`} v={units(s, d.u)} note="в час" /><Tile n="За всё время" v={units(s, d.tot)} note={D.done} /><Tile n="Обычно в день" v={units(s, d.all * 24)} note="во всём мире" /></div>
    {line.length > 0 && line[0].p.length > 1 && <Section title="Ущерб по времени"><Chart label={`Ущерб: ${D.n}`} lines={line} from={Math.max(g!.from, g!.since)} to={g!.to} f={v => `${usd(v)} в час`} h={150} min={0} marks={g!.marks.map(m => ({ a: m.t, b: m.t + 1, m: false, n: m.n }))} live /><Seg label="Период" items={SPANS} v={span} on={setSpan} /></Section>}
    {d.who.length > 0 && <Section title="Из-за чего"><Bars list={d.who.map(w => ({ nm: w.nm, v: w.usd, on: () => openCause(w.i) }))} f={v => `${usd(v)} в час`} /></Section>}
    {d.list.length > 0 ? <Section title="Где хуже всего" end={`${d.n} из ${C.length}`}><Bars max={1} list={d.list.slice(0, 15).map(c => ({ nm: c.n, v: c.l, sub: `${usd(c.usd)} в час${c.dry > 0.05 ? `, запасы на исходе: ${pct(c.dry)}` : ''}`, col: '#C98500', on: () => go('land', { cc: c.cc }) }))} f={v => `стоит ${pct(v)}`} /></Section> : <Empty icon={ShieldCheck}>Во всех странах всё как обычно.</Empty>}
    <Section title="Почему без интернета встаёт"><p class="lead">{D.how}</p><p class="note">Запасов хватает примерно на {duration(D.hours * 3600000)}, сначала они закрывают {pct(D.cover)} потерь.{D.link.length > 0 && ` Зависит ещё от: ${D.link.map(l => SEC[l[0]].n.toLowerCase()).join(', ')}.`}</p></Section>
    <Btn icon={Banknote} onClick={() => { paint('sec', s); nav.close() }}>Показать на карте</Btn></div></>
}
export function First() { const l = useAsk(() => sim.labFirst(), [], 2000); return <><Head icon={ListOrdered} title="Что чинить первым" sub="Сверху то, что дороже всего каждый час" /><div class="body">{l?.length ? l.map((c, k) => <CauseCard key={c.i} c={c} n={k + 1} />) : <Empty icon={ShieldCheck}>Чинить нечего. Люди живут спокойно.</Empty>}</div></> }
export function Bills() {
  const l = useAsk(() => sim.labBills(), [], 3000), now = gameNow(), max = l?.[0]?.usd ?? 1
  return <><Head icon={ReceiptText} title="Счёт за поломки" sub="Самое дорогое сверху" /><div class="body">{l?.length ? <div class="bills">{l.map(b => { const I = CAUSE_ICON[b.k]; return <button type="button" key={b.i} onClick={() => { feel('tap'); openCause(b.i) }}><I size={20} /><span class="grow"><b>{b.nm}</b><small>{whenText(b.a, now)}{b.b ? `, длилось ${duration(Math.max(6e4, Math.round((b.b - b.a) / 6e4) * 6e4))}` : ', ещё идёт'}{b.secs.length > 0 && <><br />Дороже всего: {b.secs.slice(0, 2).map(s => s.n.toLowerCase()).join(', ')}</>}</small></span><em>{usd(b.usd)}</em><i><u style={{ transform: `scaleX(${b.usd / max})` }} /></i></button> })}</div> : <Empty icon={ReceiptText}>Пока ничего дорогого не случилось.</Empty>}</div></>
}
export function Loss() {
  const [span, setSpan] = useState(86400000), [on, setOn] = useState<string[]>([]), g = useAsk(() => sim.labLoss(span), [span], 4000), order = useMemo(() => (g ? [...g.lines].sort((a, b) => b.p.reduce((x, p) => x + p.v, 0) - a.p.reduce((x, p) => x + p.v, 0)) : []), [g]), pick = on.length ? on : order.slice(0, 4).map(l => l.s as string), lines = useMemo(() => (g ? pick.map((k, j) => ({ name: SEC[k as Sec].n, color: C5[j % 4], p: g.lines.find(l => l.s === k)?.p ?? [] })) : []), [g, pick.join()]), total = useMemo(() => (g ? [{ name: 'Всего', color: '#C98500', p: g.total }] : []), [g])
  return <><Head icon={ChartArea} title="Ущерб подробно" sub="До четырёх сфер на одном графике" /><div class="body"><Seg label="Период" items={SPANS} v={span} on={setSpan} />{g && g.all.length > 1 ? <><Chart label="Ущерб по сферам" lines={lines} from={Math.max(g.from, g.since)} to={g.to} f={usd} h={220} min={0} live marks={g.marks.map(m => ({ a: m.t, b: m.t + 1, m: false, n: m.n }))} /><div class="tags">{SECS.map(s => <button type="button" key={s} class={pick.includes(s) ? 'on' : ''} onClick={() => { feel('tap'); setOn(pick.includes(s) ? pick.filter(x => x !== s) : [...pick, s].slice(-4)) }}>{SEC[s].n}</button>)}</div><Section title="Накопилось"><Chart label="Ущерб нарастающим итогом" lines={total} from={Math.max(g.from, g.since)} to={g.to} f={usd} h={140} min={0} live /></Section></> : <p class="note">График появится через минуту.</p>}</div></>
}
