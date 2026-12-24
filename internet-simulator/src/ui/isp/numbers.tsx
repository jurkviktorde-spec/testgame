import { ChartSpline, Coins, History, ListFilter } from 'lucide-preact'
import { useState } from 'preact/hooks'
import { sim } from '../../app/client'
import type { Key } from '../../isp/engine'
import { duration, pct } from '../../sim/format'
import type { Cut } from '../../worker/isp'
import { Chart, type Line, SERIES } from '../chart'
import { Btn, Empty, Fact, Head, Row, Section, Seg, Toggle, useAsk, useTick } from '../kit'
import { whenText } from '../words'
import { Bars, cash, comma, METRIC, people, plus, share, Tile } from './kit'
import { at, go, isp, useLand } from './state'

const H = 3600000, D = 24 * H, SPANS: [number, string][] = [[H, 'Час'], [D, 'Сутки'], [7 * D, 'Неделя'], [30 * D, 'Месяц'], [365 * D, 'Год'], [0, 'Всё']]
export function Sum() {
  const l = useLand(), [span, setSpan] = useState(D), s = useAsk(() => sim.ispSeries(...at(), 'all', span), [span, isp.v.b, isp.v.cc], 5000), b = useAsk(() => sim.ispShareSeries(...at(), isp.v.land?.b.mob ? 'm' : 'h', span), [span, isp.v.b, isp.v.cc], 8000); useTick(5000); if (!l) return null; const n = l.now, m = l.b.mob
  return <><Head icon={ChartSpline} title={l.b.nm} sub={`${l.name}, работает ${duration(Math.max(60000, l.t - l.at))}`} /><div class="body">
    <div class="tilesq"><Tile k="all" l={l} note={`${plus(l.hour.add - l.hour.lost)} за час`} /><Tile k="online" l={l} />{m && <Tile k="mob" l={l} name="Мобильные" />}{l.b.home && <Tile k="home" l={l} name="Дома" />}{m && <Tile k="shareM" l={l} name="Доля рынка" />}{!m && <Tile k="shareH" l={l} name="Доля рынка" />}
      <Tile k="inc" l={l} name="Прибыль за месяц" v={cash(n.incM - n.outM, l)} tone={n.incM < n.outM ? 'bad' : ''} note={n.incM < n.outM ? 'пока убыток, это нормально' : undefined} /><Tile k="quality" l={l} tone={n.quality < 45 ? 'bad' : ''} /><Tile k="stars" l={l} tone={l.stars < 2.8 ? 'bad' : ''} note="из 5" /></div>
    <Seg label="Период" items={SPANS} v={span} on={setSpan} />
    <Section title="Абоненты">{s && s.p.length > 1 ? <Chart label="Абоненты" lines={[{ name: 'Абоненты', p: s.p }]} from={Math.max(s.from, s.since)} to={s.to} f={people} h={150} min={0} marks={s.marks.map(x => ({ a: x.t, b: x.t + 1, m: x.k !== 'fault', n: x.x }))} live /> : <p class="note">График появится через несколько минут.</p>}</Section>
    <div class="acts pair"><Btn onClick={() => go('metric', { key: 'gain' })}>Приход и уход</Btn><Btn onClick={() => go('cuts')}>Кто они и где</Btn></div>
    <Section title={m ? 'Доля рынка мобильной связи' : 'Доля домашнего интернета'} end="%">{b && <Chart label="Доля рынка" lines={b.lines.map((x, i) => ({ name: x.nm, color: SERIES[i], p: x.p }))} from={Math.max(b.from, b.since)} to={b.to} f={v => share(v / 100)} h={150} min={0} live />}<p class="note">Линии настоящих операторов двигает игра: это симуляция, а не их отчёты.</p></Section>
    <Section title="Как работает сеть"><div class="tilesq">{m && <><Tile k="cov" l={l} /><Tile k="area" l={l} /><Tile k="speed" l={l} name="Скорость" /><Tile k="load" l={l} tone={n.load > 0.85 ? 'bad' : ''} /><Tile k="drops" l={l} /></>}<Tile k="ping" l={l} /><Tile k="traffic" l={l} /><Tile k="up" l={l} name="Без сбоев всего" v={METRIC.up.f(l.up, l)} /><Tile k="compl" l={l} /></div></Section>
    <Row icon={Coins} title="Деньги" sub="Доход, расходы, окупаемость" onClick={() => go('money')} /><Row icon={History} title="Что происходило" sub={l.ev[0] ? `${whenText(l.ev[0].t, l.t)}: ${l.ev[0].x}` : ''} onClick={() => go('events')} />
  </div></>
}
/** One number: chart for any period, comparison with the period before, events, plain words. */
export function Metric({ k, cut, name }: { k: Key; cut: string; name: string }) {
  const l = useLand(), m = METRIC[k], [span, setSpan] = useState(D), [cmp, setCmp] = useState(false), pair = k === 'gain' || k === 'lost' || k === 'inc' || k === 'out', deps = [k, span, cut, cmp, isp.v.b, isp.v.cc]
  const s = useAsk(async () => { const [b, c] = at(); if (pair) { const [x, y] = await Promise.all((k === 'gain' || k === 'lost' ? ['gain', 'lost'] as const : ['inc', 'out'] as const).map(q => sim.ispBars(b, c, q, span, 30))); return { ...x, two: y.p, old: null } } const now = await sim.ispSeries(b, c, k, span, 0, cut), old = cmp && span ? await sim.ispSeries(b, c, k, span, now.from, cut) : null; return { ...now, two: null, old } }, deps, 5000); if (!l) return null
  const f = (v: number) => m.f(v, l), isGain = k === 'gain' || k === 'lost', lines: Line[] = !s ? [] : s.two ? [{ name: isGain ? 'Пришли' : 'Доход', p: s.p, color: SERIES[0] }, { name: isGain ? 'Ушли' : 'Расход', p: s.two, color: SERIES[2] }] : [{ name: cmp ? 'Сейчас' : name || m.n, p: s.p, color: SERIES[0] }, ...(s.old && s.old.p.length > 1 ? [{ name: 'Период раньше', p: s.old.p.map(p => ({ t: p.t + span, v: p.v })), color: SERIES[2] }] : [])]
  const vals = s?.p.map(p => p.v) ?? [], now = cut ? (vals.at(-1) ?? 0) : m.now(l), sum = s?.two ? [s.p, s.two].map(q => q.reduce((a, x) => a + x.v, 0)) : null
  return <><Head icon={ChartSpline} title={name || m.n} sub={cut ? m.n : undefined} /><div class="body"><div class="metric-n"><b class="numeral">{sum ? (isGain ? plus(sum[0] - sum[1]) : cash(sum[0] - sum[1], l)) : f(now)}</b><small>{sum ? 'итог за выбранное время' : vals.length > 2 && !cut ? `от ${f(Math.min(...vals))} до ${f(Math.max(...vals))}` : 'сейчас'}</small></div>
    <Seg label="Период" items={SPANS} v={span} on={v => setSpan(v)} />{s && s.p.length > 1 ? <Chart label={m.n} lines={lines} from={Math.max(s.from, cmp && s.old && s.old.p.length > 1 ? s.from : Math.min(s.since, s.to - 600000) > s.from ? s.since : s.from)} to={s.to} f={f} h={220} min={['ping', 'speed', 'stars', 'quality', 'up'].includes(k) ? undefined : 0} max={m.max && !cut && k !== 'up' ? m.max : undefined} marks={s.marks.map(x => ({ a: x.t, b: x.t + 1, m: x.k !== 'fault', n: x.x }))} live /> : <p class="note">График появится через несколько минут.</p>}
    {sum && <div class="facts two"><Fact name={isGain ? 'Пришли' : 'Доход'} v={f(sum[0])} /><Fact name={isGain ? 'Ушли' : 'Расход'} v={f(sum[1])} /></div>}
    {!pair && !!span && <Toggle on={cmp} set={setCmp}>Сравнить с прошлым периодом</Toggle>}
    <p class="lead">{m.x}</p>{(k === 'all' || k === 'mob' || k === 'home') && !cut && <Btn icon={ListFilter} onClick={() => go('cuts')}>По регионам, городам, тарифам и группам</Btn>}
    {s && s.marks.length > 0 && <Section title="События на графике">{s.marks.slice(-8).reverse().map(x => <p class="ev" key={x.t + x.x}><time>{whenText(x.t, l.t)}</time>{x.x}</p>)}</Section>}</div></>
}
const CUTS: [Cut, string][] = [['region', 'Регионы'], ['city', 'Города'], ['tariff', 'Тарифы'], ['tech', 'Связь'], ['group', 'Кто они']]
export function Cuts() {
  const l = useLand(), [by, setBy] = useState<Cut>('region'), d = useAsk(() => sim.ispCut(...at(), by), [by, isp.v.b, isp.v.cc], 4000); if (!l) return null
  return <><Head icon={ListFilter} title="Кто ваши абоненты" sub={d ? `Всего ${people(d.all)}` : ''} /><div class="body"><Seg label="Как разделить" items={CUTS} v={by} on={setBy} />{d && (d.list.length ? <Bars list={d.list.slice(0, 40).map(x => ({ nm: x.nm, v: x.n, sub: d.all ? share(x.n / d.all) : '', on: by === 'city' ? undefined : () => go('metric', { key: 'all', cut: x.id, name: x.nm }) }))} f={people} /> : <Empty icon={ListFilter}>Пока никого. Первые клиенты приходят через несколько минут после запуска.</Empty>)}
    <p class="note">{by === 'tech' ? 'Общий пакет считается и телефоном, и домом, поэтому сумма здесь может быть больше числа абонентов.' : by === 'city' ? 'Города, где есть ваш сигнал или кабель. Люди за городом собраны в «Остальных местах».' : 'Сумма всегда равна общему числу абонентов. Нажмите на строку, чтобы увидеть график.'}</p></div></>
}
export function Money() {
  const l = useLand(), c = useAsk(() => sim.ispCosts(...at()), [isp.v.b, isp.v.cc], 3000); if (!l || !c) return <Head icon={Coins} title="Деньги" />; const p = c.inc - c.out, x = { rate: c.rate, cur: c.cur }
  return <><Head icon={Coins} title="Деньги" sub="Бюджет бесконечный, но счёт честный" /><div class="body"><div class="metric-n"><b class={`numeral ${p < 0 ? 'bad' : 'ok'}`}>{cash(p, x)}</b><small>{p < 0 ? 'убыток в месяц. Он ничего не запрещает' : 'прибыль в месяц'}</small></div>
    <div class="facts two"><Fact name="Доход в месяц" v={cash(c.inc, x)} /><Fact name="Расход в месяц" v={cash(c.out, x)} /><Fact name="Средний доход с абонента" v={cash(c.arpu, x)} note="в месяц" /><Fact name="Вложено в сеть и частоты" v={cash(c.capex, x)} /><Fact name="Окупится" v={c.back === null ? 'не скоро' : c.back <= 0 ? 'уже окупилось' : c.back > 240 ? 'больше 20 лет' : c.back > 18 ? `через ${comma(c.back / 12, 1)} года` : `через ${Math.ceil(c.back)} мес.`} note="при нынешней прибыли" /><Fact name="Оценка компании" v={cash(c.worth, x)} note="сеть, прибыль и клиенты" /></div>
    <Btn icon={ChartSpline} onClick={() => go('metric', { key: 'inc' })}>График дохода и расхода</Btn><Section title="Куда уходят деньги" end="в месяц"><Bars list={c.costs.slice().sort((a, b) => b[1] - a[1]).map(([nm, v]) => ({ nm, v, sub: pct(v / c.out), col: '#C98500' }))} f={v => cash(v, x)} /></Section>
    <Section title="Что приносит деньги" end="в месяц">{c.by.length ? <Bars list={c.by.map(t => ({ nm: t.nm, v: t.v, sub: pct(t.v / Math.max(1, c.inc)) }))} f={v => cash(v, x)} /> : <p class="note">Пока никто не платит.</p>}</Section></div></>
}
export function Events() { const l = useLand(); if (!l) return null; return <><Head icon={History} title="Что происходило" /><div class="body">{l.ev.map(e => <p class={`ev ${e.k === 'fault' ? 'bad' : ''}`} key={e.t + e.x}><time>{whenText(e.t, l.t)}</time>{e.x}</p>)}{!l.ev.length && <Empty icon={History}>Здесь появятся стройки, цены, аварии и ходы конкурентов.</Empty>}<p class="note">Действия конкурентов придумывает игра. Это симуляция, а не новости о настоящих компаниях.</p></div></> }
