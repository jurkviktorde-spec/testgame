import { ChartSpline, Clock3, Coins, History, ListFilter, Star } from 'lucide-preact'
import { useState } from 'preact/hooks'
import { sim } from '../../app/client'
import { PAINT } from '../../fon/data'
import type { Key } from '../../fon/engine'
import type { Cut } from '../../worker/fon'
import { duration, pct } from '../../sim/format'
import { Chart, type Line, SERIES } from '../chart'
import { Btn, Empty, Fact, Head, Row, Section, Seg, Toggle, useAsk } from '../kit'
import { Bars, plus } from '../isp/kit'
import { whenText } from '../words'
import { comma, fine, METRIC, part, PART, Stars, Tile, usd } from './kit'
import { go, useInfo } from './state'

const H = 3600000, D = 24 * H, SPANS: [number, string][] = [[H, 'Час'], [D, 'Сутки'], [7 * D, 'Неделя'], [30 * D, 'Месяц'], [365 * D, 'Год'], [0, 'Всё']], marksOf = (s: { marks: { t: number; x: string; k: string }[] }) => s.marks.map(x => ({ a: x.t, b: x.t + 1, m: x.k !== 'fault', n: x.x }))
export function Sum() {
  const i = useInfo(), [span, setSpan] = useState(D), s = useAsk(() => sim.fonSeries('fleet', span), [span], 5000), f = useAsk(() => sim.fonSeries('fresh', span), [span], 5000), b = useAsk(() => sim.fonBars('sold', span, 30), [span], 5000), op = useAsk(() => sim.fonOpinion(), [], 5000); if (!i) return null; const n = i.now, p = n.incD - n.outD, sold = b?.p.reduce((a, x) => a + x.v, 0) ?? 0
  return <><Head icon={ChartSpline} title={i.nm} sub={`Телефоны продаются в ${i.lands} странах`} /><div class="body">
    <div class="tilesq"><Tile k="fleet" i={i} /><Tile k="on" i={i} note={n.off > 1 ? `без интернета ${fine(n.off)}` : undefined} /><Tile k="use" i={i} /><Tile k="day" i={i} note={`${fine(i.hour)} в час`} /><Tile k="fresh" i={i} name="Последнее обновление" /><Tile k="stars" i={i} tone={n.stars < 3 ? 'bad' : ''} note="из 5" /><Tile k="inc" i={i} name="Прибыль за месяц" v={usd(p * 30)} tone={p < 0 ? 'bad' : ''} /><Tile k="share" i={i} /></div>
    <Seg label="Период" items={SPANS} v={span} on={setSpan} />
    <Section title="Телефоны у людей">{s && s.p.length > 1 ? <Chart label="Телефоны у людей" lines={[{ name: 'Телефоны', p: s.p }]} from={Math.max(s.from, s.since)} to={s.to} f={fine} h={150} min0={Math.min(...s.p.map(x => x.v)) * 0.98} marks={marksOf(s)} live /> : <p class="note">График появится через несколько минут.</p>}</Section>
    <Section title="Продажи" end={`${fine(sold)} за это время`}>{b && b.p.length > 1 && <Chart label="Продажи" lines={[{ name: 'Продано', p: b.p, color: SERIES[1] }]} from={b.from} to={b.to} f={fine} h={150} min={0} marks={marksOf(b)} live />}</Section>
    <Section title="С последним обновлением">{f && f.p.length > 1 && <Chart label="Доля обновлённых" lines={[{ name: 'Обновлены', p: f.p, color: '#A18CFF' }]} from={Math.max(f.from, f.since)} to={f.to} f={part} h={150} min={0} max={1} marks={marksOf(f)} live />}</Section>
    <div class="acts pair"><Btn icon={ListFilter} onClick={() => go('cuts')}>Где и какие</Btn><Btn icon={Clock3} onClick={() => go('day')}>День и ночь</Btn></div>
    {op && <Section title="Чем довольны" end="из 100"><div class="why-l">{(Object.keys(PART) as (keyof typeof PART)[]).map(k => <div key={k}><span>{PART[k]}</span><b>{Math.round(op.parts[k] * 100)}</b><i><u class={op.parts[k] < 0.4 ? 'bad' : ''} style={{ transform: `scaleX(${op.parts[k]})` }} /></i></div>)}</div></Section>}
    <Section title="Здоровье телефонов"><div class="tilesq"><Tile k="crash" i={i} tone={n.crash > 1.5 ? 'bad' : ''} /><Tile k="bat" i={i} /><Tile k="safe" i={i} tone={n.safe < 0.5 ? 'bad' : ''} /><Tile k="traffic" i={i} /><Tile k="compl" i={i} /><Tile k="queue" i={i} tone={n.queue > 5 ? 'bad' : ''} /><Tile k="stock" i={i} /><Tile k="base" i={i} name="Среди всех телефонов" /></div></Section>
    <Section title="Любимые цвета" end="по продажам"><Paint v={i.paint} /></Section>
    <Row icon={Coins} title="Деньги" sub="Доход, расходы, на что уходят" onClick={() => go('money')} /><Row icon={History} title="Что происходило" sub={i.ev[0] ? `${whenText(i.ev[0].t, i.t)}: ${i.ev[0].x}` : ''} onClick={() => go('events')} /></div></>
}
function Paint({ v }: { v: number[] }) { const W = v.reduce((a, x) => a + x, 0) || 1, l = PAINT.map((p, k) => ({ n: p[0], c: p[1], v: v[k] / W })).filter(x => x.v > 0.005).sort((a, b) => b.v - a.v); return <div class="paint"><div>{l.map(x => <i key={x.n} style={{ background: x.c, flexGrow: x.v }} />)}</div><p>{l.map(x => <span key={x.n}><i style={{ background: x.c }} />{x.n} {pct(x.v)}</span>)}</p></div> }
export function Metric({ k, cut, name }: { k: Key; cut: string; name: string }) {
  const i = useInfo(), m = METRIC[k], [span, setSpan] = useState(D), [cmp, setCmp] = useState(false), pair = k === 'sold' || k === 'gone' || k === 'inc' || k === 'out', money = k === 'inc' || k === 'out'
  const s = useAsk(async () => { if (pair) { const [x, y] = await Promise.all((money ? ['inc', 'out'] as const : ['sold', 'gone'] as const).map(q => sim.fonBars(q, span, 30))); return { ...x, two: y.p, old: null } } const now = await sim.fonSeries(k, span, 0, cut), old = cmp && span ? await sim.fonSeries(k, span, now.from, cut) : null; return { ...now, two: null, old } }, [k, span, cut, cmp], 5000); if (!i) return null
  const lines: Line[] = !s ? [] : s.two ? [{ name: money ? 'Доход' : 'Продано', p: s.p, color: SERIES[0] }, { name: money ? 'Расход' : 'Ушли', p: s.two, color: SERIES[2] }] : [{ name: cmp ? 'Сейчас' : name || m.n, p: s.p, color: SERIES[0] }, ...(s.old && s.old.p.length > 1 ? [{ name: 'Период раньше', p: s.old.p.map(p => ({ t: p.t + span, v: p.v })), color: SERIES[2] }] : [])]
  const vals = s?.p.map(p => p.v) ?? [], now = cut ? (vals.at(-1) ?? 0) : m.now(i), t = s?.two ? [s.p, s.two].map(q => q.reduce((a, x) => a + x.v, 0)) : null
  return <><Head icon={ChartSpline} title={name || m.n} sub={cut ? m.n : undefined} /><div class="body"><div class="metric-n"><b class="numeral">{t ? (money ? usd(t[0] - t[1]) : plus(t[0] - t[1])) : m.f(now)}</b><small>{t ? 'итог за выбранное время' : vals.length > 2 && !cut ? `от ${m.f(Math.min(...vals))} до ${m.f(Math.max(...vals))}` : 'сейчас'}</small></div>
    <Seg label="Период" items={SPANS} v={span} on={setSpan} />{s && s.p.length > 1 ? <Chart label={m.n} lines={lines} from={Math.max(s.from, s.since)} to={s.to} f={m.f} h={220} min={m.low || cut ? undefined : 0} min0={m.low || cut ? Math.min(...vals) * 0.98 : undefined} max={m.max} marks={marksOf(s)} live /> : <p class="note">График появится через несколько минут.</p>}
    {t && <div class="facts two"><Fact name={money ? 'Доход' : 'Продано'} v={m.f(t[0])} /><Fact name={money ? 'Расход' : 'Ушли'} v={m.f(t[1])} /></div>}
    {!pair && !!span && <Toggle on={cmp} set={setCmp}>Сравнить с прошлым периодом</Toggle>}
    <p class="lead">{m.x}</p>{k === 'fleet' && !cut && <div class="acts pair"><Btn icon={ListFilter} onClick={() => go('cuts')}>Где и какие</Btn><Btn onClick={() => go('metric', { key: 'sold' })}>Пришли и ушли</Btn></div>}{k === 'day' && <Btn onClick={() => go('metric', { key: 'sold' })}>Продано и ушло</Btn>}{(k === 'on' || k === 'use') && <Btn icon={Clock3} onClick={() => go('day')}>День и ночь по всему миру</Btn>}{k === 'share' && <Btn onClick={() => go('market', { cc: i.hq })}>Сравнить с другими брендами</Btn>}{k === 'stars' && <Btn icon={Star} onClick={() => go('people')}>Читать отзывы</Btn>}
    {s && s.marks.length > 0 && <Section title="События на графике">{s.marks.slice(-8).reverse().map(x => <p class="ev" key={x.t + x.x}><time>{whenText(x.t, i.t)}</time>{x.x}</p>)}</Section>}</div></>
}
const CUTS: [Cut, string][] = [['region', 'Регионы'], ['country', 'Страны'], ['model', 'Модели'], ['version', 'Прошивки']]
export function Cuts() {
  const [by, setBy] = useState<Cut>('region'), d = useAsk(() => sim.fonCut(by), [by], 4000)
  return <><Head icon={ListFilter} title="Где и какие телефоны" sub={d ? `Всего ${fine(d.all)}` : ''} /><div class="body"><Seg label="Как разделить" items={CUTS} v={by} on={setBy} />{d && (d.list.length ? <Bars list={d.list.slice(0, 60).map(x => ({ nm: x.nm, v: x.n, sub: part(x.n / Math.max(1, d.all)), on: () => (by === 'country' ? go('land', { cc: x.id.slice(1) }) : go('metric', { key: 'fleet', cut: x.id, name: x.nm })) }))} f={fine} /> : <Empty icon={ListFilter}>Пока никто не купил ваш телефон.</Empty>)}<p class="note">Сумма всегда равна общему числу телефонов.</p></div></>
}
export function Money() {
  const i = useInfo(); if (!i) return null; const n = i.now, p = n.incD - n.outD
  return <><Head icon={Coins} title="Деньги" sub="Бюджет бесконечный, но счёт честный" /><div class="body"><div class="metric-n"><b class={`numeral ${p < 0 ? 'bad' : 'ok'}`}>{usd(p * 30)}</b><small>{p < 0 ? 'убыток в месяц. Он ничего не запрещает' : 'прибыль в месяц'}</small></div><div class="facts two"><Fact name="Доход в месяц" v={usd(n.incD * 30)} /><Fact name="Расход в месяц" v={usd(n.outD * 30)} /><Fact name="Заработано за всё время" v={usd(i.inc - i.out)} /><Fact name="Вложено в новинки" v={usd(i.capex)} /></div><Btn icon={ChartSpline} onClick={() => go('metric', { key: 'inc' })}>График дохода и расхода</Btn>
    <Section title="Куда уходят деньги" end="в месяц"><Bars list={n.costs.slice().sort((a, b) => b[1] - a[1]).map(([nm, v]) => ({ nm, v: v * 30, sub: pct(v / Math.max(1, n.outD)), col: '#C98500' }))} f={usd} /></Section><p class="note">Из цены в магазине вы получаете около 79%, остальное берут налоги и продавцы. Это упрощение игры.</p></div></>
}
export function Events() { const i = useInfo(); if (!i) return null; return <><Head icon={History} title="Что происходило" /><div class="body">{i.ev.map(e => <p class={`ev ${e.k === 'fault' ? 'bad' : ''}`} key={e.t + e.x}><time>{whenText(e.t, i.t)}</time>{e.x}</p>)}{!i.ev.length && <Empty icon={History}>Здесь появятся новинки, цены, обновления и ошибки.</Empty>}<p class="note">Действия других производителей придумывает игра. Это симуляция, а не новости о настоящих компаниях.</p></div></> }
export function Day() {
  const i = useInfo(), d = useAsk(() => sim.fonDay(), [], 20000); if (!i) return null; const n = i.now
  return <><Head icon={Clock3} title="День и ночь" sub="Последние 24 часа по времени телефона" /><div class="body"><div class="facts two"><Fact name="Включены" v={fine(n.on)} note={`из ${fine(n.fleet)}`} /><Fact name="Пользуются" v={fine(n.use)} /><Fact name="Выключены" v={fine(n.fleet - n.on)} /><Fact name="Без интернета" v={fine(n.off)} /></div>{d && <Chart label="Пользуются телефоном" lines={[{ name: 'Пользуются', p: d.map(x => ({ t: x.t, v: x.use })) }]} from={d[0].t} to={d[d.length - 1].t} f={fine} h={190} min={0} live />}{d && <Section title="Включены"><Chart label="Включены" lines={[{ name: 'Включены', p: d.map(x => ({ t: x.t, v: x.on })), color: SERIES[1] }]} from={d[0].t} to={d[d.length - 1].t} f={fine} h={150} min0={Math.min(...d.map(x => x.on)) * 0.97} live /></Section>}<p class="note">Волна складывается из всех часовых поясов: пока Европа спит, просыпается Азия.</p></div></>
}
void [Stars, comma, duration]
