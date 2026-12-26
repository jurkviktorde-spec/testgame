import { Check, CircleDot, Clock3, HeartHandshake, MapPin, Newspaper, PartyPopper, Route, Share2, Ship, ShieldCheck, Star, Truck, Users, Wrench } from 'lucide-preact'
import { useMemo, useState } from 'preact/hooks'
import { feel, live, nav, sfx, sim, ui, type Screen } from '../app/client'
import { use } from '../app/store'
import { big, duration, int, plural } from '../sim/format'
import { KINDS } from '../sim/kinds'
import { MIN, forecast, lossAt } from '../sim/repair'
import { roughly } from '../sim/notify'
import type { AttackKind, HistoryItem, Incident } from '../sim/types'
import { Chart } from './chart'
import { chipState, worst } from './hud'
import { Btn, countryName, Empty, Fact, gameNow, Head, kindOf, nameOf, Num, objRow, Row, Section, TYPE_ICON, useAsk, useTick } from './kit'
import { AtkLive, AtkReport, ATK_ICON } from './attack'
import { CostNote } from './lab/kit'
import { shareCard } from './share'
import { StatusText } from './sites'
import { Reply, Said } from './talk'
import { whenText } from './words'

const about = (ms: number) => duration(roughly(ms))
export function IncScreen({ id }: { id: string }) {
  const i = use(live, v => v.slow?.incidents.find(x => x.id === id) ?? null); use(live, v => v.slow); useTick(500)
  const old = useAsk(() => sim.historyItem(id), [id, !i]); if (!i) return old ? <Result item={old} /> : <><Head title="Авария" /><Empty icon={ShieldCheck}>Эта авария уже закончилась.</Empty></>
  return i.atk ? <AtkLive key={i.id} i={i} /> : <Live key={i.id} i={i} />
}
function Live({ i }: { i: Incident }) {
  const now = gameNow(), f = forecast(i, now), loss = lossAt(i, now), out = i.impact.people * loss, back = i.impact.people - out, detour = !!i.by && now >= i.by + i.byMs, def = KINDS[i.kind], ship = i.route?.kind === 'ship', C = live.v.w.data.countries
  const curve = useAsk(() => sim.curve(i.id), [i.id], 1000)
  const to = Math.max(now, i.at + 60000), line = useMemo(() => [{ name: 'Людей в сети', color: '#2FA597', p: (curve ?? []).map((v, k, a) => ({ t: i.at + ((to - i.at) * k) / Math.max(1, a.length - 1), v: v * i.impact.people })) }], [curve])
  const fix = (m?: string) => { sfx('fix'); feel('heavy'); void sim.fix(i.id, m) }, est = i.stages.reduce((a, s) => a + s.est, 0)
  return <>
    <Head icon={TYPE_ICON[kindOf(i.target)]} title={i.title} sub={i.text} tone={i.start ? 'warn' : 'bad'} />
    <div class="body">
      <div class="facts three"><Fact name="Людей задело" v={<Num v={i.impact.people} f={big} />} /><Fact name="Устройств" v={<Num v={i.impact.devices} f={big} />} /><Fact name="Серверов" v={<Num v={i.impact.servers} f={big} />} /></div>
      <div class={`people ${loss > 0.4 ? 'bad' : loss > 0.02 ? 'warn' : 'ok'}`}><Users size={22} /><div class="grow"><b>{out < 1 ? 'Все люди снова в сети' : <>Без связи <Num v={out} f={big} /></>}</b><small>{out < 1 ? 'Осталось довести ремонт до конца' : i.by && !detour ? `Обход заработает через ${duration(i.by + i.byMs - now)}` : detour ? (i.bk < 0.6 ? 'Обход работает, но запасных путей мало, интернет медленный' : 'Обход работает, остальные вернутся после ремонта') : back > 1 ? `Уже вернулись ${big(back)}` : 'Обход вернёт большинство за несколько минут'}</small><u><i style={{ transform: `scaleX(${1 - loss})` }} /></u></div></div>
      {f ? <div class="repair">
        <div class="repair-h"><b>{f.name}</b><span>этап {f.stage + 1} из {i.stages.length}</span></div>
        <u class="bar"><i style={{ transform: `scaleX(${f.progress})` }} /></u>
        <div class="facts two"><Fact name="Прошло" v={duration(Math.floor(f.passed / 1000) * 1000)} /><Fact name="Осталось около" v={about(f.left)} note={`до ${whenText(now + f.left, now)}`} /></div>
        {f.why && <p class="why">{f.why}. Прогноз сдвинулся{f.late > MIN ? ` на ${about(f.late)}` : ''}.</p>}
        {i.route && <p class="route">{ship ? <Ship size={18} /> : <Truck size={18} />}{ship ? `Судно вышло из порта ${i.route.from}, путь ${int(i.route.km)} км` : `Бригада: ${i.route.from}, путь ${int(i.route.km)} км`}</p>}
        <ol class="stages">{i.stages.map((s, k) => <li key={s.id} class={k < f.stage ? 'done' : k === f.stage ? 'now' : ''}>{k < f.stage ? <Check size={16} /> : <CircleDot size={16} />}<span>{s.name}</span><small>{k < f.stage ? duration(Math.round(s.ms / MIN) * MIN) : k === f.stage ? 'сейчас' : about(s.est)}</small></li>)}</ol>
      </div> : <p class="lead">Обычно такой ремонт занимает около {about(est)}. {i.route?.kind === 'ship' ? `Судно пойдёт из порта ${i.route.from}.` : ''} Если вас нет, через {about(Math.max(MIN, i.at + i.duty - now))} начнёт дежурная команда.</p>}
      <div class="acts">
        {!i.by && !i.start && <Btn icon={Route} hint="Пустить трафик другим путём, люди вернутся за минуты" onClick={() => { sfx('stage'); void sim.bypass(i.target) }}>Обойти поломку</Btn>}
        {i.crews < 3 && <Btn icon={ship ? Ship : Truck} hint="Работа на месте пойдёт быстрее, дорога и погода останутся прежними" onClick={() => { sfx('build'); void sim.crews(i.id) }}>{ship ? 'Ещё одно судно' : 'Ещё одна бригада'}</Btn>}
      </div>
      <CostNote id={i.id} />
      <Section title="Падение и восстановление"><Chart label="Сколько задетых людей в сети" lines={line} from={i.at} to={to} f={big} h={120} max={i.impact.people} live /></Section>
      <Section title="Где задело">{i.impact.by.slice(0, 6).map(([c, p]) => <Row key={c} title={C[c].name} end={big(p * loss) === '0' ? 'в сети' : big(p * loss)} sub={`Задело ${big(p)}`} onClick={() => nav.open({ k: 'object', id: 'c:' + C[c].cc })} />)}{i.impact.by.length > 6 && <p class="note">И ещё {i.impact.by.length - 6} {plural(i.impact.by.length - 6, 'страна', 'страны', 'стран')}</p>}{!i.impact.by.length && <p class="note">Почти никто не заметил.</p>}</Section>
      <SiteHits id={i.id} />
      <Said topic={i.id} /><Reply id={i.id} />
      <Section title="Что сломалось">{objRow(i.target)}</Section>
      <Log log={i.log} now={now} />
      <details class="pro"><summary>Для профи: способ ремонта</summary>{def.methods.map(m => <button type="button" key={m.id} class={`opt ${i.method === m.id && i.start ? 'on' : ''}`} disabled={!!i.start} onClick={() => fix(m.id)}><b>{m.name}</b><small>{m.hint}</small><em>{m.dur > 0.05 ? 'дольше' : m.dur < -0.05 ? 'быстрее' : 'обычный срок'} · износ {m.wear > 0 ? 'вырастет' : m.wear < 0 ? 'снизится' : 'не изменится'}</em></button>)}{!!i.start && <p class="note">Способ выбран, ремонт уже идёт.</p>}</details>
    </div>
    <footer class="foot">{!i.start ? <Btn id="fix" icon={Wrench} tone="main" class="big" sound={false} onClick={() => fix()}>Починить</Btn> : !i.by ? <Btn id="detour" icon={Route} tone="main" class="big" sound={false} hint="Люди вернутся в сеть за минуты" onClick={() => { sfx('stage'); void sim.bypass(i.target) }}>Обойти поломку</Btn> : <Btn icon={MapPin} class="big" hint={f ? `Готово примерно ${whenText(now + f.left, now)}` : undefined} onClick={nav.close}>Смотреть на глобусе</Btn>}</footer>
  </>
}
/** Sites that a breakage or an attack hits, and how they feel now. */
export function SiteHits({ id }: { id: string }) {
  const hit = useAsk(() => sim.siteHits(id), [id], 2000), [all, setAll] = useState(false); if (!hit?.list.length) return null
  return <Section title={hit.soon ? 'Сайты под угрозой' : 'Пострадавшие сайты'} end={String(hit.list.length)}><p class="lead">{hit.line}.</p><div class="hits">{hit.list.slice(0, all ? 200 : 8).map(x => <button type="button" key={x.id} onClick={() => { feel('tap'); nav.open({ k: 'site', id: x.id }) }}><span class="grow"><b>{x.name}</b><small>{x.world ? 'по всему миру' : x.where || `в ${x.n} ${plural(x.n, 'стране', 'странах', 'странах')}`}</small></span>{x.now || !x.bad ? <StatusText st={x.now} /> : <span class="st slow">ещё сбоит местами</span>}</button>)}</div>{hit.list.length > 8 && <Btn tone="quiet" onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Показать все ${hit.list.length}`}</Btn>}</Section>
}
export function Log({ log, now }: { log: { t: number; text: string }[]; now: number }) { return <Section title="Как всё было"><ol class="log">{log.map((l, k) => <li key={k}><time>{whenText(l.t, now)}</time><span>{l.text}</span></li>)}</ol></Section> }
export const Stars = ({ n }: { n: number }) => <span class="stars" aria-label={`Звёзд: ${n} из 3`}>{[1, 2, 3].map(k => <Star key={k} size={34} class={k <= n ? 'on' : ''} fill={k <= n ? 'currentColor' : 'none'} style={{ animationDelay: `${k * 130}ms` }} />)}</span>
export function Result({ item: h }: { item: HistoryItem }) { return h.atk ? <AtkReport h={h} /> : <Repaired h={h} /> }
function Repaired({ h }: { h: HistoryItem }) {
  const line = useMemo(() => [{ name: 'Людей в сети', color: '#2FA597', p: h.curve.map((v, k, a) => ({ t: h.at + ((h.end - h.at) * k) / Math.max(1, a.length - 1), v: v * h.people })) }], [h])
  return <>
    <Head icon={PartyPopper} title={h.byPlayer ? 'Починили!' : 'Ремонт завершён'} sub={h.title} tone="ok" />
    <div class="body">
      <div class="result"><Stars n={h.stars} /><p>{h.byPlayer ? (h.stars === 3 ? 'Быстро заметили и быстро вернули людей в сеть.' : h.stars === 2 ? 'Хорошо. Ещё звезда даётся за реакцию до 5 минут и возврат людей за 2 часа.' : 'Готово. Звёзды дают за быстрый старт ремонта и обход, а не за длину ремонта.') : 'Дежурная команда справилась без вас.'}</p></div>
      <div class="facts two"><Fact name="Вернули в сеть" v={<Num v={h.people} f={big} ms={1200} />} note="человек" /><Fact name="Связь вернулась через" v={duration(Math.round(h.backMs / MIN) * MIN)} /><Fact name="Ремонт длился" v={duration(Math.round(h.repairMs / MIN) * MIN)} /><Fact name="Устройств задело" v={big(h.devices)} /></div>
      <CostNote id={h.id} />
      <Section title="Падение и восстановление"><Chart label="Сколько задетых людей в сети" lines={line} from={h.at} to={h.end} f={big} h={120} max={h.people || 1} /></Section>
      <Section title="Больше всего задело">{h.countries.slice(0, 5).map(([c, p]) => <Row key={c} title={live.v.w.data.countries[c].name} end={big(p)} />)}</Section>
      <Said topic={h.id} /><Log log={h.log} now={h.end} />{h.method && <p class="note">Способ: {h.method.toLowerCase()}</p>}
    </div>
    <footer class="foot two"><Btn icon={Share2} onClick={() => void shareCard(h)}>Поделиться</Btn><Btn icon={HeartHandshake} tone="main" class="big" onClick={nav.close}>Отлично</Btn></footer>
  </>
}
export function Incidents() {
  const l = use(live, v => v.slow?.incidents) ?? []; useTick(1000); const now = gameNow(), wait = l.filter(i => (!i.start || !i.by) && !i.atk?.me).length
  return <><Head icon={Wrench} title="Аварии и атаки" sub={l.length ? `${l.length} ${plural(l.length, 'авария', 'аварии', 'аварий')}` : undefined} />
    <div class="body">{!l.length && <Empty icon={ShieldCheck}>Всё работает. Можно отдохнуть или устроить хаос самому.</Empty>}{worst(l).map(i => { const c = chipState(i, now); return <Row key={i.id} icon={i.atk ? ATK_ICON[i.kind as AttackKind] : TYPE_ICON[kindOf(i.target)]} tone={i.start ? 'warn' : 'bad'} title={i.title} sub={<>{c.text}<br />{c.out > 1 ? `Без связи ${big(c.out)}` : 'Люди снова в сети'}</>} onClick={() => nav.open({ k: 'inc', id: i.id })} /> })}</div>
    {wait > 0 && <footer class="foot"><Btn icon={Wrench} tone="main" class="big" sound={false} onClick={() => { sfx('fix'); feel('heavy'); void sim.fixAll() }} hint="Ремонт и обход для каждой поломки">Починить всё</Btn></footer>}</>
}
export function Away() {
  const a = use(ui, u => u.away); if (!a) return null; const mine = a.items.filter(i => i.byPlayer).length, atk = a.items.filter(i => i.atk).length, close = () => ui.set({ away: null }), now = live.v.slow!.incidents.length, press = a.press.filter(p => p.phase !== 'detail' && p.phase !== 'repair').slice(-4).reverse()
  const go = (x: Screen) => { close(); nav.root(x) }
  return <div class="veil"><div class="modal away"><Clock3 size={34} class="acc" /><h2>Пока тебя не было</h2><p>Прошло {duration(Math.round((a.to - a.from) / MIN) * MIN)}. {a.spawned || a.items.length ? `Новых сбоев: ${a.spawned}, закончилось: ${a.items.length}${atk ? `, из них атак: ${atk}` : ''}${mine ? `, твоими руками: ${mine}` : ''}.` : 'Всё работало спокойно.'}{a.mine.n ? ` Твои серверы: работают ${a.mine.up} из ${a.mine.n}${a.mine.trouble ? `, нужна помощь: ${a.mine.trouble}` : ''}.` : ''}</p>
    <div class="scroll">{press.length > 0 && <Section title="Главное в новостях">{press.map(p => <Row key={p.id} icon={Newspaper} title={p.h} sub={whenText(p.t, a.to)} onClick={() => go({ k: 'news' })} />)}</Section>}{a.items.length > 0 && <Section title="Уже закончилось">{a.items.slice(-10).reverse().map(i => <Row key={i.id} icon={Check} tone="ok" title={i.title} sub={`Задело ${big(i.people)} · связь вернулась через ${duration(Math.round(i.backMs / MIN) * MIN)}`} onClick={() => go({ k: 'result', item: i })} />)}</Section>}</div>
    {now > 0 && <Btn icon={MapPin} onClick={() => go({ k: 'incidents' })}>Идут сейчас: {now}</Btn>}<Btn tone="main" class="big" onClick={close}>Продолжить</Btn></div></div>
}
export { countryName, nameOf }
