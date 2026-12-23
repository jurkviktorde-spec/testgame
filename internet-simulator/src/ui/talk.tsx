import { Angry, Annoyed, CheckCheck, Clock3, Flag, Frown, Globe, Heart, Laugh, MapPin, Meh, MessageCircle, MicOff, Newspaper, Share2, Smile, Wrench } from 'lucide-preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { feel, live, nav, sfx, sim, toast, worldData } from '../app/client'
import { G } from '../app/globe-ref'
import { use } from '../app/store'
import { OUTLETS } from '../data/phrases'
import { duration, int, plural } from '../sim/format'
import { MIN } from '../sim/repair'
import { roughly } from '../sim/notify'
import type { Answer, Article, Post } from '../sim/types'
import { placeTime } from '../sim/zones'
import { Chart } from './chart'
import { Btn, Empty, Fact, feelTone, gameNow, Head, IconBtn, nameOf, Row, Section, Seg, TYPE_ICON, kindOf, useAsk, useTick, type IconT } from './kit'
import { shareNews } from './share'
import { whenText } from './words'

const PHASE: Record<Article['phase'], [string, string]> = { urgent: ['Срочно', 'bad'], detail: ['Подробности', ''], repair: ['Идёт ремонт', 'warn'], back: ['Связь восстановлена', 'ok'], final: ['Итоги', 'ok'], info: ['Сеть', ''], record: ['Рекорд', 'ok'], calm: ['Спокойно', 'ok'], mine: ['Новый сервер', 'ok'] }
/** Shows on the globe whatever the news is about. */
export function showPlace(a: { ent: string; lat: number; lon: number }) { nav.close(); G.v?.flyTo(a.lat, a.lon, a.ent ? 1.7 : 2.6); if (a.ent) G.v?.select(a.ent) }
export function openStory(id: string) { if (live.v.slow?.incidents.some(i => i.id === id)) nav.open({ k: 'inc', id }); else void sim.historyItem(id).then(h => { if (h) nav.open({ k: 'result', item: h }); else toast('Эта история давно закончилась', 'info') }) }

/** The picture is drawn only when the card comes into view, one after another. */
let queue: (() => void)[] = [], busy = false
const next = () => { const f = queue.shift(); if (!f) { busy = false; return } busy = true; requestAnimationFrame(() => { f(); setTimeout(next, 30) }) }
function Picture({ a }: { a: Article }) {
  const el = useRef<HTMLDivElement>(null), [src, set] = useState('')
  useEffect(() => { let gone = false; const ob = new IntersectionObserver(e => { if (!e[0].isIntersecting) return; ob.disconnect(); queue.push(() => { if (!gone) set(G.v?.thumb(a.lat, a.lon, a.ent ? 1.62 : 2.9) ?? '') }); if (!busy) next() }); ob.observe(el.current!); return () => { gone = true; ob.disconnect() } }, [a.id])
  return <div class="pic" ref={el}>{src && <img src={src} alt="" />}</div>
}
function Card({ a, now, all }: { a: Article; now: number; all: Article[] }) {
  const o = OUTLETS[a.by], [name, tone] = PHASE[a.phase], chain = a.story ? all.filter(x => x.story === a.story && x.t <= a.t).map(x => PHASE[x.phase][0]).filter((x, i, l) => l.indexOf(x) === i) : []
  return <article class={`paper o${a.by}`}><Picture a={a} /><header><b>{o.name}</b><time>{whenText(a.t, now)}</time><i class={tone}>{name}</i></header><h3>{a.h}</h3><p>{a.x}</p>{chain.length > 1 && <small class="chain">{chain.join(' → ')}</small>}
    <footer><Btn icon={MapPin} tone="quiet" onClick={() => showPlace(a)}>Показать на карте</Btn>{a.story && <Btn tone="quiet" onClick={() => openStory(a.story)}>Подробнее</Btn>}<IconBtn icon={Share2} label="Поделиться картинкой" onClick={() => void shareNews(a)} /></footer></article>
}
export function News({ tab = 'press', topic = '' }: { tab?: 'press' | 'people'; topic?: string }) {
  const [t, setT] = useState(tab)
  return <><Head icon={Newspaper} title={t === 'press' ? 'Новости' : 'Что пишут люди'} sub="Издания, люди и события выдуманы" /><div class="body"><Seg label="Раздел" items={[['press', 'Новости'], ['people', 'Что пишут люди']]} v={t} on={setT} />{t === 'press' ? <Press /> : <People first={topic} />}</div></>
}
function Press() {
  const l = use(live, v => v.slow?.press) ?? [], [f, set] = useState<'all' | 'urgent' | 'good'>('all'), [n, more] = useState(12); useTick(20000); const now = gameNow()
  const show = l.filter(a => f === 'all' || (f === 'urgent' ? a.phase === 'urgent' : ['back', 'final', 'record', 'calm', 'mine'].includes(a.phase))).slice().reverse()
  return <><div class="tags">{([['all', 'Все'], ['urgent', 'Срочные'], ['good', 'Хорошие']] as const).map(([k, name]) => <button type="button" key={k} class={f === k ? 'on' : ''} aria-pressed={f === k} onClick={() => { feel('tap'); set(k) }}>{name}</button>)}</div>{!show.length && <Empty icon={Newspaper}>Пока тихо. Журналисты пьют чай.</Empty>}{show.slice(0, n).map(a => <Card key={a.id} a={a} now={now} all={l} />)}{show.length > n && <Btn tone="quiet" onClick={() => more(n + 12)}>Показать ещё</Btn>}</>
}

const FACE: Record<Post['tone'], IconT> = { ask: Meh, angry: Angry, joke: Laugh, panic: Frown, tip: Wrench, glad: Smile, calm: Smile, own: CheckCheck }
/** Likes come gradually, the more the longer a message is seen. */
const likes = (p: Post, now: number) => Math.round(p.k * (1 - Math.exp(-(now - p.t) / (25 * MIN))))
function Message({ p, now, go = true }: { p: Post; now: number; go?: boolean }) {
  const C = worldData.countries[p.c], own = p.c < 0, I = FACE[p.tone], re = p.re.filter(r => r.t <= now)
  return <article class={`post ${p.tone}`}><header><I size={18} /><b>{own ? 'Вы' : p.who}</b><small>{own ? whenText(p.t, now) : `${C.name}, ${placeTime(p.t, C.cc, C.lat, C.lon)}`}</small></header><p>{p.x}</p><footer><span><Heart size={14} />{int(likes(p, now))}</span><span><MessageCircle size={14} />{re.length}</span>{go && p.topic && <button type="button" onClick={() => { feel('tap'); if (p.topic.startsWith('a:')) nav.open({ k: 'site', id: p.topic.split(':').slice(0, 2).join(':') }); else if (/^i\d/.test(p.topic)) openStory(p.topic); else nav.open({ k: 'object', id: p.topic }) }}>О чём это</button>}</footer>{re.length > 0 && <ul>{re.map(r => <li key={r.who + r.t}><b>{r.who}</b> {r.x}</li>)}</ul>}</article>
}
function People({ first }: { first: string }) {
  const feed = use(live, v => v.slow?.feed) ?? [], topics = useAsk(() => sim.topics(), [], 4000) ?? [], [at, set] = useState(first), [n, more] = useState(25); useTick(3000); const now = gameNow()
  const l = feed.filter(p => p.t <= now && (!at || p.topic === at)).sort((a, b) => b.t - a.t), name = topics.find(t => t.id === at)
  return <><MoodLine />
    <Section title="Обсуждаемое">{!topics.length && <p class="note">Горячих тем нет, люди болтают о своём.</p>}<div class="topics">{at && <button type="button" class="on" onClick={() => { feel('tap'); set('') }}><b>Все темы</b><small>показать всё подряд</small></button>}{topics.map(t => <button type="button" key={t.id} class={t.id === at ? 'on' : ''} aria-pressed={t.id === at} onClick={() => { feel('tap'); set(t.id === at ? '' : t.id) }}><b>{t.name}</b><small>{t.over ? 'уже починили · ' : ''}{t.n} {plural(t.n, 'сообщение', 'сообщения', 'сообщений')}</small></button>)}</div></Section>
    {at && <Reply id={at} />}
    <Section title={at ? name?.name ?? 'Сообщения по теме' : 'Лента'}>{!l.length && <Empty icon={MessageCircle}>{at ? 'Об этом пока никто не пишет.' : 'Здесь появятся сообщения людей.'}</Empty>}{l.slice(0, n).map(p => <Message key={p.id} p={p} now={now} />)}{l.length > n && <Btn tone="quiet" onClick={() => more(n + 30)}>Показать ещё</Btn>}</Section></>
}
/** The last messages about one breakage, for its own screen. */
export function Said({ topic }: { topic: string }) {
  const feed = use(live, v => v.slow?.feed) ?? []; useTick(3000); const now = gameNow(), l = feed.filter(p => p.topic === topic && p.t <= now).slice(-3).reverse(); if (!l.length) return null
  return <Section title="Что пишут люди">{l.map(p => <Message key={p.id} p={p} now={now} go={false} />)}<Row icon={MessageCircle} title="Все сообщения по теме" onClick={() => nav.open({ k: 'news', tab: 'people', topic })} /></Section>
}
const ANSWER: [Answer, string, IconT][] = [['known', 'Мы знаем о проблеме', CheckCheck], ['eta', 'Чиним, осталось примерно…', Clock3], ['sorry', 'Извините', Heart], ['fine', 'Всё работает', Smile], ['silent', 'Промолчать', MicOff]]
/** One-button answers of the player to the people. A promise that is not kept costs trust. */
export function Reply({ id }: { id: string }) {
  const [v, bump] = useState(0), a = useAsk(() => sim.answers(id), [id, v], 2500); if (!a) return null; const now = gameNow(), left = duration(roughly(Math.max(MIN, a.left))), working = a.over || a.lost < Math.max(20000, a.people * 0.1)
  const say = (k: Answer) => { sfx('tap'); void sim.answer(id, k).then(e => { if (e) toast(e, 'info'); else { feel('ok'); toast(k === 'silent' ? 'Вы промолчали' : 'Ответ отправлен', k === 'silent' ? 'info' : 'ok') } bump(x => x + 1) }) }
  const hint: Record<Answer, string> = { known: 'Люди любят, когда им говорят сразу', eta: a.left > 0 ? `Обещание: ${left}. Не успеете, доверие упадёт` : a.over ? 'Уже починили' : 'Сначала начните ремонт', sorry: 'Немного успокоит', fine: working ? 'Это правда, люди обрадуются' : 'Это пока неправда, доверие сильно упадёт', silent: 'Доверие немного снизится' }
  return <Section title="Ответить людям">{a.vow && <p class="why">Вы обещали закончить к {whenText(a.vow.until, now)}.</p>}<div class="answers">{ANSWER.map(([k, name, I]) => { const done = !!a.said[k] && k !== 'eta'; return <button type="button" key={k} class={a.said[k] ? 'done' : ''} disabled={done || (k === 'eta' && a.left <= 0)} onClick={() => say(k)}><I size={20} /><span><b>{k === 'eta' && a.left > 0 ? `Чиним, осталось примерно ${left}` : name}</b><small>{a.said[k] ? `Сказано в ${whenText(a.said[k]!, now)}` : hint[k]}</small></span></button> })}</div></Section>
}

// ---------------------------------------------------------------- mood and trust
const face = (v: number): IconT => (v < 30 ? Angry : v < 45 ? Frown : v < 60 ? Annoyed : v < 72 ? Meh : Smile), word = (v: number) => (v < 30 ? 'злятся' : v < 45 ? 'недовольны' : v < 60 ? 'ворчат' : v < 72 ? 'спокойны' : 'довольны')
function MoodLine() { const m = use(live, v => v.s?.mood ?? 74), t = use(live, v => v.s?.trust ?? 75), I = face(m); return <button type="button" class="moodline" onClick={() => { feel('tap'); nav.open({ k: 'moods' }) }}><I size={30} class={feelTone(m)} /><span class="grow"><b>Люди {word(m)}</b><small>Настроение {Math.round(m)} из 100 · доверие {Math.round(t)} из 100</small></span></button> }
export function Moods() {
  const [k, set] = useState<'c' | 'a'>('c'), l = useAsk(() => sim.feelings(k), [k], 3000), [n, more] = useState(20), m = use(live, v => v.s?.mood ?? 74), t = use(live, v => v.s?.trust ?? 75)
  return <><Head icon={Smile} title="Настроение людей" sub="Сначала те, кому хуже всего" /><div class="body"><div class="facts two"><Fact name="Настроение в мире" v={`${Math.round(m)} из 100`} note={`люди ${word(m)}`} tone={feelTone(m) === 'ok' ? '' : feelTone(m)} /><Fact name="Доверие к вам" v={`${Math.round(t)} из 100`} note="растёт от быстрых и честных ответов" tone={feelTone(t) === 'ok' ? '' : feelTone(t)} /></div><Row icon={Globe} title="Графики для всего мира" onClick={() => nav.open({ k: 'mood', id: 'world' })} /><Seg label="Что показать" items={[['c', 'Страны'], ['a', 'Сайты']]} v={k} on={x => { set(x); more(20) }} />
    {!l && <div class="skeleton" />}{l?.slice(0, n).map(x => <Row key={x.id} icon={k === 'c' ? Flag : Globe} title={x.name} sub={`${word(x.mood)} · доверие ${Math.round(x.trust)}`} end={<span class={feelTone(x.mood)}>{Math.round(x.mood)}</span>} onClick={() => nav.open({ k: 'mood', id: x.id })} />)}{l && l.length > n && <Btn tone="quiet" onClick={() => more(n + 40)}>Показать ещё</Btn>}</div></>
}
const SPANS: [number, string][] = [[3600000, 'Час'], [86400000, 'Сутки'], [7 * 86400000, 'Неделя'], [30 * 86400000, 'Месяц']]
export function Mood({ id }: { id: string }) {
  const [span, set] = useState(86400000), s = useAsk(() => sim.moodSeries(id, span), [id, span], 3000), f = useAsk(() => sim.feeling(id), [id], 2000), lines = useMemo(() => [{ name: 'Настроение', color: '#4F86E8', p: s?.lines[0].p ?? [] }, { name: 'Доверие', color: '#2FA597', p: s?.lines[1].p ?? [] }], [s])
  const feed = use(live, v => v.slow?.feed) ?? [], now = gameNow(), c = id.startsWith('c:') ? worldData.countries.findIndex(x => 'c:' + x.cc === id) : -1, l = feed.filter(p => p.t <= now && (id === 'world' || (c >= 0 ? p.c === c : p.x.includes(nameOf(id))))).slice(-4).reverse()
  return <><Head icon={TYPE_ICON[kindOf(id)]} title={nameOf(id)} sub="Настроение и доверие" /><div class="body">{f && <div class="facts two"><Fact name="Настроение" v={`${Math.round(f.mood)} из 100`} note={`люди ${word(f.mood)}`} tone={feelTone(f.mood) === 'ok' ? '' : feelTone(f.mood)} /><Fact name="Доверие" v={`${Math.round(f.trust)} из 100`} tone={feelTone(f.trust) === 'ok' ? '' : feelTone(f.trust)} /></div>}<Seg label="Период" items={SPANS} v={span} on={set} />{s && s.lines[0].p.length > 1 ? <Chart label="Настроение и доверие" lines={lines} from={Math.max(s.from, Math.min(s.since, s.to - 60000))} to={s.to} f={v => String(Math.round(v))} min={0} max={100} h={170} live /> : <div class="chart-wait">Собираем данные для графика…</div>}<p class="note">Настроение падает, когда сайты не открываются, и быстро возвращается после ремонта. Доверие помнит дольше: его поднимают быстрая реакция и честные ответы, а снижают молчание и невыполненные обещания.</p>{!!l.length && <Section title="Что пишут люди">{l.map(p => <Message key={p.id} p={p} now={now} />)}</Section>}{id !== 'world' && <Row icon={TYPE_ICON[kindOf(id)]} title="Открыть карточку" onClick={() => nav.open(id.startsWith('a:') ? { k: 'site', id } : { k: 'object', id })} />}</div></>
}
