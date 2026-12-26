import { ArrowLeft, Building, CalendarClock, ChevronDown, Gauge, Hammer, LineChart, Minus, Plus, Power, RefreshCw, RotateCcw, Route, Server, Shield, ShieldAlert, Smile, Snowflake, Star, Trash2, TrendingUp, Wrench, Swords, HeartPulse } from 'lucide-preact'
import { useMemo, useState } from 'preact/hooks'
import { feel, live, nav, setPrefs, prefs, sfx, sim, toast, worldData, type Screen } from '../app/client'
import { use } from '../app/store'
import { big, duration, int, pct, plural, uptimePct } from '../sim/format'
import { ATK } from '../sim/attacks'
import type { AttackKind } from '../sim/types'
import { groupOf, PROVIDERS, SW, TYPE_HINT } from '../sim/names'
import { roughly } from '../sim/notify'
import { SIZES } from '../sim/mine'
import { MIN } from '../sim/repair'
import { CONSTELLATIONS } from '../sim/sats'
import { placeTime } from '../sim/zones'
import { Guards } from './attack'
import { Chart } from './chart'
import { chipState, tbps } from './hud'
import { MineBlock } from './mine'
import { forecastText } from './sites'
import { dateText, whenText } from './words'
import { Btn, countryName, Empty, Fact, gameNow, Head, IconBtn, kindOf, loadTone, Meter, nameOf, Num, objRow, Row, Section, subOf, Trend, TYPE_ICON, useAsk, useTick } from './kit'

const about = (ms: number) => duration(roughly(ms))
const isGroup = (id: string) => /^[cps]:/.test(id) || id === 'world'
const HALF = 12 * MIN
export function ObjectScreen({ id }: { id: string }) {
  const w = use(live, v => v.w), fav = use(live, v => !!v.slow?.fav.includes(id)), kind = kindOf(id); if (!isGroup(id) && !w.node(id) && !w.cable(id)) return <><Head title="Объект" /><Empty icon={Server}>Этого объекта больше нет.</Empty></>
  return <><Head icon={TYPE_ICON[kind]} title={nameOf(id)} sub={subOf(id)} tools={<IconBtn icon={Star} label={fav ? 'Убрать из избранного' : 'В избранное'} on={fav} onClick={() => { void sim.fav(id); sfx('tap') }} />} /><Card key={id} id={id} /></>
}
function LoadBlock({ id, load, usual, peak, trend, name }: { id: string; load: number; usual: number; peak: number; trend: number; name: string }) {
  const s = useAsk(() => sim.series([id], id === 'world' ? 4 : 0, HALF), [id], 1000), mal = useAsk(() => (isGroup(id) ? Promise.resolve([]) : sim.hostile(id, HALF)), [id], 1500), lines = useMemo(() => [{ name: mal?.length ? 'Вся нагрузка' : 'Нагрузка', color: '#2FA597', p: s?.lines[0].p ?? [] }, ...(mal?.length ? [{ name: 'Вредоносные запросы', color: '#D55181', p: mal }] : [])], [s, mal])
  return <div class="load"><div class="load-h"><Num v={load} f={v => pct(v)} class={`numeral huge ${loadTone(load)}`} /><div class="grow"><b>{name}</b>{live.v.w.node(id)?.mine ? <small>своя мощность: {SIZES[live.v.w.node(id)!.mine!.size].name.toLowerCase()}</small> : <><small>{usual >= 0 ? `обычно в это время ${pct(usual)}` : 'среднее по всем объектам'}</small><small>пик за сутки {pct(peak)}</small></>}</div><Trend v={trend} /></div>
    {s && s.lines[0].p.length > 1 ? <Chart label={`Нагрузка за последние минуты: ${pct(load)}`} lines={lines} from={Math.max(s.from, Math.min(s.since, s.to - 60000))} to={s.to} f={v => pct(v)} min={0} max={1} h={96} live /> : <div class="chart-wait">Собираем данные для графика…</div>}</div>
}
const STATUS = { ok: ['ok', 'Работает'], warn: ['warn', 'Работает с перебоями'], down: ['bad', 'Не работает'], off: ['manual', 'Выключено вами'] } as const
function Card({ id }: { id: string }) {
  const c = useAsk(() => sim.card(id), [id], 1000), slow = use(live, v => v.slow), w = use(live, v => v.w), [forecastFor, setF] = useState(0); useTick(1000)
  const group = /^[cp]:/.test(id), off = slow?.offs[id], ids = useAsk(() => (group ? sim.group(id) : Promise.resolve([id])), [id, group]), allOff = !!ids && ids.length > 0 && ids.filter(x => !x.startsWith('c:')).every(x => slow?.offs[x]?.w === 1) || !!off
  const f = useAsk(() => (ids && !id.startsWith('s:') && id !== 'world' ? sim.forecast(ids) : Promise.resolve(null)), [ids, forecastFor, slow?.offs], 6000)
  if (!c || !slow) return <div class="body"><div class="skeleton" /></div>
  const inc = slow.incidents.find(i => i.target === id), now = gameNow(), st = off ? (off.up ? 'warn' : off.w < 1 ? 'manual' : 'off') : inc ? (inc.start ? 'warn' : 'down') : c.status, n = c.node, cb = c.cable, node = w.node(id), jobs = slow.jobs.filter(j => j.target === id), canSwitch = !!(n || cb || group)
  const [tone, text] = st === 'manual' ? ['manual', 'Часть выключена вами'] : off?.up ? ['warn', `Включается, ещё ${duration(Math.max(0, off.up.b - now))}`] : n?.st.maint ? ['manual', 'На обслуживании'] : inc?.start ? ['warn', 'Чиним'] : allOff ? STATUS.off : STATUS[st as keyof typeof STATUS] ?? STATUS.ok
  const flip = (on: boolean) => { sfx(on ? 'on' : 'off'); feel('heavy'); void sim.switch(ids ?? [id], on, on ? nameOf(id) : `${nameOf(id)}: выключено`).then(k => { if (!k) toast(on ? 'Уже включено' : 'Уже выключено'); setF(x => x + 1) }) }
  const fix = () => { sfx('fix'); feel('heavy'); if (inc) void sim.fix(inc.id); else void sim.repair(id) }, repel = () => { sfx('fix'); feel('heavy'); void sim.defend(inc!.id, ATK[inc!.kind as AttackKind].acts.repel ? 'repel' : 'isolate'); nav.open({ k: 'inc', id: inc!.id }) }
  const wear = n?.st.wear ?? cb?.st.wear ?? 0, sat = CONSTELLATIONS.find(x => x.id === id), country = id.startsWith('c:') ? worldData.countries.find(x => 'c:' + x.cc === id) : undefined, mine = !!node?.mine
  return <><div class="body">
    <div class={`status ${tone}`}><i />{text}<span>{uptimePct(c.uptime)} uptime</span></div>
    {inc && (() => { const x = chipState(inc, now); return <Row icon={Wrench} tone={inc.start ? 'warn' : 'bad'} title={inc.title} sub={<>{x.text}<br />{x.out > 1 ? `Без связи ${big(x.out)}` : inc.atk && !inc.start ? 'Пока почти никто не заметил' : 'Люди снова в сети'}</>} onClick={() => nav.open({ k: 'inc', id: inc.id })} /> })()}
    {(n?.load !== undefined || cb || isGroup(id)) && <LoadBlock id={id} load={c.load} usual={c.usual} peak={c.peak} trend={c.trend} name={cb ? 'канал занят' : 'нагрузка'} />}
    {n && node && node.t !== 'land' && <div class="meters"><Meter name="Процессор" v={n.cpu} /><Meter name="Память" v={n.mem} /><Meter name="Диски" v={n.disk} /><Meter name="Сеть" v={n.net} text={tbps(n.tbps)} /></div>}
    <div class="facts two">
      {n && node!.t !== 'land' && <>{(!sat || sat.users > 0) && <Fact name="Людей сейчас" v={<Num v={n.users} f={big} />} note={sat ? 'оценка' : undefined} />}<Fact name="Запросов в секунду" v={<Num v={n.rps} f={big} />} /><Fact name="Температура" v={<Num v={n.temp} f={v => `${v.toFixed(1).replace('.', ',')}°`} />} tone={n.temp > 38 ? 'bad' : n.temp > 32 ? 'warn' : ''} /><Fact name="Потребляет" v={<Num v={n.mw} f={v => (v < 1 ? `${int(v * 1000)}\u00a0кВт` : `${v < 100 ? v.toFixed(1).replace('.', ',') : int(v)}\u00a0МВт`)} />} /></>}
      {cb && <><Fact name="Туда" v={<Num v={cb.ab} f={tbps} />} note={`потери ${pct(cb.lostAb, 1)}`} /><Fact name="Обратно" v={<Num v={cb.ba} f={tbps} />} note={`потери ${pct(cb.lostBa, 1)}`} /><Fact name="Максимум" v={tbps(cb.cap)} note="оценка" /><Fact name="Задержка" v={<Num v={cb.latency} f={v => `${v.toFixed(1).replace('.', ',')}\u00a0мс`} />} /></>}
      {id.startsWith('c:') && <><Fact name="Людей онлайн" v={<Num v={c.users} f={big} />} /><Fact name="Трафик" v={<Num v={c.traffic} f={tbps} />} /><Fact name="Задержка" v={<Num v={c.latency} f={v => `${int(v)}\u00a0мс`} />} /></>}
      {id.startsWith('p:') && <><Fact name="Людей сейчас" v={<Num v={c.users} f={big} />} /><Fact name="Объектов" v={ids?.length ?? '…'} /></>}
      {c.health && <><Fact name="Людей сейчас" v={<Num v={c.users} f={big} />} /><Fact name="Работает для" v={pct(c.health.health, 1)} note={c.health.why} tone={c.health.health < 0.9 ? 'bad' : c.health.health < 0.99 ? 'warn' : ''} /></>}
      {node && node.t !== 'sat' && node.t !== 'land' && <Fact name="Серверов" v={big(node.srv)} note={['ix', 'cloud', 'dc', 'cdn', 'net'].includes(node.t) ? 'оценка' : undefined} />}{sat && <Fact name="Спутников" v={int(sat.count)} note="оценка" />}
      {(node && node.t !== 'sat' || country) && <Fact name="Местное время" v={placeTime(now, (node?.cc ?? country?.cc)!, (node ?? country)!.lat, (node ?? country)!.lon)} note={country ? 'в центре страны' : undefined} />}
    </div>
    {!!(inc || off) && <Row icon={LineChart} title="Uptime и графики" sub="История, сбои, сравнение с другими" end={uptimePct(c.uptime)} onClick={() => nav.open({ k: 'uptime', id })} />}
    {jobs.map(j => <Row key={j.id} icon={Hammer} title={j.name} sub={`Готово через ${about(j.end - now)}, ${whenText(j.end, now)}`} onClick={() => nav.open({ k: 'job', id: j.id })} />)}
    {canSwitch && !allOff && f && f.people > 0 && <p class="lead">Если выключить, без связи останутся примерно {big(f.people)} {plural(f.people, 'человек', 'человека', 'человек')} и {big(f.devices)} устройств.</p>}
    {canSwitch && !allOff && f && f.sites.length > 0 && <p class="lead">{forecastText(f.sites)}</p>}
    <div class="acts">
      {(n || cb) && !(inc && !inc.start) && !allOff && <Btn icon={Wrench} hint={inc ? 'Ремонт уже идёт' : `Профилактика: убрать износ ${pct(wear)}`} disabled={!!inc} sound={false} onClick={fix}>Починить</Btn>}
      {inc && !inc.by && !inc.atk && <Btn icon={Route} hint="Люди вернутся в сеть за минуты" onClick={() => void sim.bypass(id)}>Обойти поломку</Btn>}
      {!inc && (n || cb) && node?.t !== 'sat' && !allOff && <Btn icon={Route} hint={(n ? n.st.bypass : cb!.st.bypass) ? 'Вернуть трафик сюда' : 'Пустить трафик другим путём заранее'} onClick={() => void sim.bypass(id)}>{(n ? n.st.bypass : cb!.st.bypass) ? 'Снять обход' : 'Обойти'}</Btn>}
      {n && !allOff && <Btn icon={RefreshCw} hint="Серверы перезапустятся по очереди, 5–15 минут" onClick={() => void sim.restart(id)}>Перезапустить</Btn>}
      {n && node!.t !== 'sat' && !allOff && <Btn icon={Snowflake} hint={`Больше прохлады, реже перегрев. Уровень ${n.st.cool} из 3`} disabled={n.st.cool >= 3} onClick={() => void sim.level(id, 'cool')}>Охладить</Btn>}
      {(n || cb) && !allOff && <><Btn icon={TrendingUp} hint={`Больше запаса на пик. Уровень ${(n ?? cb)!.st.boost} из 3`} disabled={(n ?? cb)!.st.boost >= 3} onClick={() => void sim.level(id, 'boost')}>Усилить</Btn><Btn icon={Shield} hint={`Реже ломается. Уровень ${(n ?? cb)!.st.shield} из 3`} disabled={(n ?? cb)!.st.shield >= 3} onClick={() => void sim.level(id, 'shield')}>Защитить</Btn></>}
      {canSwitch && !(allOff) && <Btn icon={Power} tone="manual" sound={false} hint="Сразу, без подтверждения. Можно отменить" onClick={() => flip(false)}>{group ? 'Выключить всё' : 'Выключить'}</Btn>}
      {group && !allOff && ids?.some(x => slow.offs[x]) && <Btn icon={Power} sound={false} onClick={() => flip(true)} hint="Всё, что вы здесь выключили">Включить обратно</Btn>}
    </div>
    {mine && <MineBlock id={id} />}
    {(n && node!.t !== 'sat' || group) && <Guards id={id} />}
    {(n && node!.t !== 'sat' || group) && <Row icon={ShieldAlert} title="Учебная атака" sub="Проверить, выдержит ли защита" onClick={() => nav.open({ k: 'train', id })} />}
    {(n && node!.t !== 'sat' || group) && <Row icon={Swords} title="Атаковать самому" sub="Своя операция с прогнозом, защитники ответят сами" onClick={() => nav.open({ k: 'lab', p: 'atk', id })} />}{id.startsWith('c:') && <Row icon={HeartPulse} title="Чем живёт страна" sub="Оплата, такси, больницы и ущерб прямо сейчас" onClick={() => nav.open({ k: 'lab', p: 'land', cc: id.slice(2) })} />}
    {id.startsWith('c:') && <Row icon={Smile} title="Настроение и доверие" sub="Как люди здесь относятся к интернету" onClick={() => nav.open({ k: 'mood', id })} />}
    {n && node!.t !== 'sat' && node!.t !== 'net' && !mine && <Row icon={Server} title="Залы, стойки и серверы" sub={n.part > 0 ? `Выключено вами ${pct(n.part, n.part < 0.1 ? 2 : 0)}` : `${int(n.layout.srv)} ${plural(n.layout.srv, 'сервер', 'сервера', 'серверов')} в ${int(n.layout.racks)} ${plural(n.layout.racks, 'стойке', 'стойках', 'стойках')}. Любой можно выключить`} onClick={() => nav.open({ k: 'parts', id })} />}
    <About id={id} />
    {(n || cb) && <Pro id={id} c={c} />}
    {(node?.custom || w.cable(id)?.custom) && <Btn icon={Trash2} tone="quiet" onClick={() => { void sim.removeCustom(id); nav.close(); toast(mine ? 'Сервер убран' : 'Постройка убрана') }}>{mine ? 'Удалить сервер' : 'Снести постройку'}</Btn>}
  </div>
    <footer class="foot">{off?.up ? <Btn icon={Power} tone="manual" class="big" disabled hint={`Заработает в ${whenText(off.up.b, now)}`} onClick={() => {}}>Включается</Btn> : allOff && canSwitch ? <Btn icon={Power} tone="manual" class="big" sound={false} hint="Запуск займёт от минут до пары часов" onClick={() => flip(true)}>Включить</Btn> : off && off.w < 1 ? <Btn icon={Power} tone="manual" class="big" sound={false} hint="Включить всё, что вы здесь выключили" onClick={() => flip(true)}>Включить всё</Btn> : inc?.atk && !inc.start ? <Btn icon={ShieldAlert} tone="main" class="big" sound={false} onClick={repel}>Отразить</Btn> : inc && !inc.start ? <Btn icon={Wrench} tone="main" class="big" sound={false} onClick={fix}>Починить</Btn> : inc ? <Btn icon={Wrench} tone="main" class="big" onClick={() => nav.open({ k: 'inc', id: inc.id })}>{inc.atk ? 'Как идёт защита' : 'Как идёт ремонт'}</Btn> : <Btn icon={LineChart} tone="main" class="big" onClick={() => nav.open({ k: 'uptime', id })}>Uptime и графики</Btn>}</footer></>
}
function About({ id }: { id: string }) {
  const w = live.v.w, n = w.node(id), c = w.cable(id), slow = use(live, v => v.slow), list = useMemo(() => (id.startsWith('p:') ? w.nodes.filter(x => groupOf(x) === id.slice(2)) : id.startsWith('c:') ? w.nodes.filter(x => x.cc === id.slice(2) && x.t !== 'sat') : []).slice().sort((a, b) => b.srv - a.srv), [id, w]), [all, more] = useState(8)
  if (c) return <Section title="О кабеле"><p class="note">{c.owner ? `Владельцы: ${c.owner}. ` : ''}Длина {int(c.km)} км, работает с {c.year} года.{c.custom ? ' Построен вами.' : ''}</p>{c.lands.map(l => { const n = w.node(l); return objRow(l, n ? placeTime(gameNow(), n.cc, n.lat, n.lon) : undefined) })}</Section>
  if (n) { const lands = n.t === 'land' ? w.cables.filter(x => x.lands.includes(id)) : []; return <><Section title="Что это"><p class="note">{CONSTELLATIONS.find(x => x.id === id)?.hint ?? TYPE_HINT[n.t]}{n.op ? ` Оператор: ${n.op}.` : ''}{n.ip ? ` Адрес ${n.ip}.` : ''}{n.asn ? ` Номер сети AS${n.asn}.` : ''}</p>{n.p in PROVIDERS && !['land', 'sat'].includes(n.t) && objRow('p:' + groupOf(n))}{n.t !== 'sat' && objRow('c:' + n.cc)}</Section>{!!lands.length && <Section title="Кабели этой станции">{lands.map(x => objRow(x.id))}</Section>}</> }
  if (!list.length) return null
  return <Section title={`Объекты: ${list.length}`}>{list.slice(0, all).map(x => objRow(x.id, slow?.offs[x.id] ? 'выключено' : slow?.incidents.some(i => i.target === x.id) ? 'авария' : undefined))}{list.length > all && <Btn tone="quiet" icon={ChevronDown} onClick={() => more(all + 30)}>Показать ещё</Btn>}</Section>
}
type CardData = Awaited<ReturnType<typeof sim.card>>
function Step({ name, v, hint, up, down }: { name: string; v: string; hint: string; up: () => void; down: () => void }) { return <div class="row still"><span class="grow"><b>{name}</b><small>{hint}</small></span><IconBtn icon={Minus} label={`${name}: меньше`} onClick={down} /><b class="stepv">{v}</b><IconBtn icon={Plus} label={`${name}: больше`} onClick={up} /></div> }
function Pro({ id, c }: { id: string; c: CardData }) {
  const open = use(prefs, p => p.pro), n = c.node, cb = c.cable, prio = (n ?? cb)!.st.prio, metric = n ? 'Температура' : 'Задержка', s = useAsk(() => (open ? sim.series([id], 1, 60 * MIN) : Promise.resolve(null)), [id, open], 2000), node = live.v.w.node(id)
  const lines = useMemo(() => [{ name: metric, color: '#2FA597', p: s?.lines[0].p ?? [] }], [s]), adj = (k: Parameters<typeof sim.adjust>[1], d: number) => () => void sim.adjust(id, k, d)
  return <details class="pro" open={open} onToggle={e => { const o = (e.currentTarget as HTMLDetailsElement).open; if (o !== prefs.v.pro) setPrefs({ pro: o }) }}><summary>Для профи</summary>
    {s && <><h4>{metric} за час</h4><Chart label={metric} lines={lines} from={Math.max(s.from, Math.min(s.since, s.to - 60000))} to={s.to} f={v => (n ? `${v.toFixed(1).replace('.', ',')}°` : `${v.toFixed(1).replace('.', ',')} мс`)} h={110} min0={n ? 15 : 0} live /></>}
    <Step name="Приоритет маршрута" v={['низкий', 'обычный', 'высокий'][prio + 1]} hint="Куда сеть охотнее отправляет трафик" up={adj('prio', 1)} down={adj('prio', -1)} />
    {n && node && node.t !== 'sat' && <>
      <Step name="Резерв линий" v={`${n.st.redun}×`} hint="Запасные линии питания и связи" up={adj('redun', 1)} down={adj('redun', -1)} /><Step name="Генераторы" v={int(n.st.gens)} hint="Держат питание, когда в городе нет света" up={adj('gens', 1)} down={adj('gens', -1)} /><Step name="Инженеры" v={int(n.st.staff)} hint="Больше людей, быстрее ремонт на месте" up={adj('staff', 5)} down={adj('staff', -5)} /><Step name="Новые стойки" v={`+${n.st.racks}`} hint="Каждая ступень добавляет 10% мощности" up={adj('racks', 1)} down={adj('racks', -1)} /><Step name="Каналы связи" v={`+${n.st.links}`} hint="Запас пропускной способности" up={adj('links', 1)} down={adj('links', -1)} />
      <div class="row still"><span class="grow"><b>Версия ПО {SW[n.st.sw]}</b><small>{n.st.swPrev >= 0 ? `Можно вернуть ${SW[n.st.swPrev]}` : 'Обновление иногда ломает серверы'}</small></span></div><div class="acts pair"><Btn icon={RotateCcw} disabled={n.st.swPrev < 0} onClick={() => void sim.software(id, -1)}>Откатить</Btn><Btn icon={TrendingUp} disabled={n.st.sw >= SW.length - 1} onClick={() => void sim.software(id, 1)}>Обновить</Btn></div>
      <Btn icon={CalendarClock} onClick={() => void sim.maintain(id)} hint="Люди переходят на соседние узлы, сбоев не бывает">{n.st.maint ? 'Закончить обслуживание' : 'Режим обслуживания'}</Btn>
      <div class="facts two"><Fact name="Хранилище" v={pct(n.store)} /><Fact name="Износ" v={pct(n.st.wear)} /><Fact name="Питание" v={n.power ? 'от сети' : 'нет'} tone={n.power ? '' : 'bad'} /></div></>}
    {cb && <div class="facts two"><Fact name="Потери" v={pct(cb.lost, 1)} /><Fact name="Износ" v={pct(cb.st.wear)} /></div>}
  </details>
}
/** Halls, racks and single servers of one site. */
export function Parts({ id }: { id: string }) {
  const [path, go] = useState<number[]>([]), slow = use(live, v => v.slow), [v, bump] = useState(0), d = useAsk(() => sim.cut(id), [id, v, slow?.offs[id]?.w, !!slow?.offs[id]?.up], 1500), [page, setPage] = useState(0), [busy, setBusy] = useState(false); useTick(2000)
  const node = live.v.w.node(id); if (!d || !node) return <><Head icon={Server} title="Залы и стойки" /><div class="body"><div class="skeleton" /></div></>
  const cut = new Set(d.cut), allOff = !d.on, lvl = path.length, count = lvl === 0 ? d.halls : lvl === 1 ? Math.min(120, d.racks - path[0] * 120) : Math.min(40, d.srv - (path[0] * 120 + path[1]) * 40), word = ['зал', 'стойка', 'сервер'][lvl], PER = 60, pages = Math.ceil(count / PER)
  const up = path.map((_, k) => path.slice(0, k + 1).join('.')).some(k => cut.has(k)), key = (i: number) => [...path, i].join('.'), some = (k: string) => d.cut.some(c => c.startsWith(k + '.'))
  const boot = d.up ? new Set(d.up.cut ?? []) : null, state = (k: string) => { const isOff = allOff || up || cut.has(k); return isOff ? (boot && !boot.has(k) && !path.some((_, j) => boot.has(path.slice(0, j + 1).join('.'))) ? 'boot' : 'off') : some(k) ? 'part' : 'on' }
  const flip = (k: string, on: boolean, label: string) => { if (busy) return; setBusy(true); sfx(on ? 'on' : 'off'); feel('ok'); void (allOff && on ? sim.switch([id], true, node.name) : sim.part(id, k, on, label)).then(() => { bump(x => x + 1); setBusy(false) }) }
  const here = path.join('.'), offHere = lvl ? state(here) !== 'on' && (allOff || up) : allOff, title = lvl === 0 ? node.name : lvl === 1 ? `Зал ${path[0] + 1}` : `Зал ${path[0] + 1}, стойка ${path[1] + 1}`
  return <><Head icon={Server} title={title} sub={`${node.name} · ${int(count)} ${plural(count, word, lvl === 0 ? 'зала' : lvl === 1 ? 'стойки' : 'сервера', lvl === 0 ? 'залов' : lvl === 1 ? 'стоек' : 'серверов')}`} />
    <div class="body">{lvl > 0 && <Btn icon={ArrowLeft} tone="quiet" onClick={() => { go(path.slice(0, -1)); setPage(0) }}>{lvl === 1 ? 'Ко всем залам' : `К залу ${path[0] + 1}`}</Btn>}
      <p class="note">{lvl === 2 ? 'Коснитесь сервера, чтобы выключить или включить его.' : `Коснитесь, чтобы заглянуть внутрь. ${lvl === 0 ? 'В зале до 120 стоек.' : 'В стойке до 40 серверов.'}`}</p>
      <div class={`grid l${lvl}`}>{Array.from({ length: Math.min(PER, count - page * PER) }, (_, j) => j + page * PER).map(i => { const k = key(i), s = state(k); return <button type="button" key={k} class={s} aria-label={`${word} ${i + 1}, ${{ on: 'работает', off: 'выключен', part: 'частично выключен', boot: 'включается' }[s]}`} onClick={() => { feel('tap'); if (lvl < 2) { go([...path, i]); setPage(0) } else flip(k, s !== 'on', `${node.name}: сервер ${i + 1}`) }}>{i + 1}</button> })}</div>
      {pages > 1 && <div class="pager"><Btn disabled={!page} onClick={() => setPage(page - 1)}>Назад</Btn><span>{page * PER + 1}–{Math.min(count, (page + 1) * PER)} из {count}</span><Btn disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Дальше</Btn></div>}
      <div class="keys"><span class="on">работает</span><span class="part">часть</span><span class="boot">включается</span><span class="off">выключено</span></div>
      {d.up && <p class="why">Включается, ещё {duration(Math.max(0, d.up.b - gameNow()))}.</p>}</div>
    <footer class="foot">{lvl === 0 ? <Btn icon={Power} tone="manual" class="big" sound={false} onClick={() => { sfx(allOff || cut.size ? 'on' : 'off'); feel('heavy'); void sim.switch([id], allOff || cut.size > 0, allOff || cut.size ? node.name : `${node.name}: выключено`).then(() => bump(x => x + 1)) }}>{allOff || cut.size ? 'Включить всё' : 'Выключить целиком'}</Btn> : <Btn icon={Power} tone="manual" class="big" sound={false} onClick={() => { const on = offHere || cut.has(here) || some(here); flip(here, on, `${node.name}: ${title.toLowerCase()}`) }}>{offHere || cut.has(here) || some(here) ? 'Включить' : 'Выключить'} {lvl === 1 ? 'зал' : 'стойку'}</Btn>}</footer></>
}
export function Cluster({ ids, name }: { ids: string[]; name: string }) {
  const s = use(live, v => v.s), slow = use(live, v => v.slow), w = live.v.w, l = useMemo(() => ids.map(id => w.node(id)!).filter(Boolean).sort((a, b) => b.srv - a.srv), [ids]), [all, more] = useState(25)
  return <><Head icon={Building} title={name} sub={`${l.length} ${plural(l.length, 'объект', 'объекта', 'объектов')} рядом`} /><div class="body">{l.slice(0, all).map(n => { const v = s?.nodeLoad[w.nodeIdx.get(n.id)!] ?? 0, bad = slow?.incidents.some(i => i.target === n.id); return objRow(n.id, bad ? 'авария' : slow?.offs[n.id] ? 'выключено' : <span class={loadTone(v)}>{pct(Math.min(1, v))}</span>) })}{l.length > all && <Btn tone="quiet" icon={ChevronDown} onClick={() => more(all + 50)}>Показать ещё</Btn>}</div></>
}
export function JobScreen({ id }: { id: string }) {
  const j = use(live, v => v.slow?.jobs.find(x => x.id === id) ?? null); useTick(1000); if (!j) return <><Head icon={Hammer} title="Стройка" /><Empty icon={Hammer}>Эта работа закончена.</Empty></>
  const now = gameNow(), k = Math.min(1, (now - j.at) / Math.max(1, j.end - j.at)); let x = j.at, cur = 0; (j.stages ?? []).forEach((s, i) => { if (now >= x) cur = i; x += s.ms })
  return <><Head icon={Hammer} title={j.name} sub={j.kind === 'dc' ? `Стройка дата-центра, ${countryName((j.data as { cc: string }).cc)}` : j.kind === 'cable' ? 'Прокладка кабеля' : j.kind === 'sats' ? 'Запуск спутников' : nameOf(j.target)} /><div class="body"><div class="repair"><div class="repair-h"><b>{j.stages?.[cur].name ?? j.name}</b><span>{pct(k)}</span></div><u class="bar"><i style={{ transform: `scaleX(${k})` }} /></u><div class="facts two"><Fact name="Прошло" v={about(Math.max(MIN, now - j.at))} /><Fact name="Осталось около" v={about(j.end - now)} note={`закончим ${j.end - now > 30 * 86400000 ? dateText(j.end) : whenText(j.end, now)}`} /></div>{j.stages && <ol class="stages">{j.stages.map((s, i) => <li key={s.id} class={i < cur ? 'done' : i === cur ? 'now' : ''}><Gauge size={16} /><span>{s.name}</span><small>{about(s.ms)}</small></li>)}</ol>}</div><Btn icon={Trash2} tone="quiet" onClick={() => { void sim.cancelJob(id); nav.back(); toast('Работа отменена') }}>Отменить работу</Btn></div></>
}
export type { Screen }
