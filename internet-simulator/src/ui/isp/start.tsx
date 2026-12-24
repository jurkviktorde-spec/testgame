import { ArrowRight, Check, Flag, Plus, RadioTower, Search, Trash2 } from 'lucide-preact'
import { useState } from 'preact/hooks'
import { feel, nav, sfx, sim, toast } from '../../app/client'
import { use } from '../../app/store'
import { big } from '../../sim/format'
import { Btn, Head, Row, Section, Seg, Toggle, useAsk } from '../kit'
import { COLOURS, Logo, people, SIGNS } from './kit'
import { choose, go, isp, M, run, useLand } from './state'

type Kind = 'm' | 'h' | 'b'
const ZONES: Record<string, string> = { Berlin: 'DE', Busingen: 'DE', Vienna: 'AT', Zurich: 'CH', Moscow: 'RU', Kiev: 'UA', Kyiv: 'UA', Minsk: 'BY', Almaty: 'KZ', Warsaw: 'PL', Paris: 'FR', London: 'GB', Madrid: 'ES', Rome: 'IT', Amsterdam: 'NL', Prague: 'CZ', Riga: 'LV', Vilnius: 'LT', Tallinn: 'EE', Chisinau: 'MD', Tbilisi: 'GE', Yerevan: 'AM', Baku: 'AZ', Tashkent: 'UZ', New_York: 'US', Chicago: 'US', Los_Angeles: 'US', Istanbul: 'TR', Tokyo: 'JP' }
const here = () => { try { return ZONES[Intl.DateTimeFormat().resolvedOptions().timeZone.split('/').pop()!] ?? 'DE' } catch { return 'DE' } }
const NAMES = ['Волна', 'Маяк', 'Сота', 'Близко', 'Комета', 'Северный ветер', 'Алло', 'Искра', 'Горизонт', 'Полюс']
type Town = Awaited<ReturnType<typeof sim.ispTowns>>[number]

function CountryChoice({ cc, set, skip = [] }: { cc: string; set: (cc: string) => void; skip?: string[] }) {
  const all = useAsk(() => sim.ispCountries(), []), [open, setOpen] = useState(false), [q, setQ] = useState(''), c = all?.find(x => x.cc === cc), n = (s: string) => s.toLowerCase().replaceAll('ё', 'е')
  if (!open) return <Row icon={Flag} title={c?.name ?? '…'} sub={c && `Операторы: ${c.mob.join(', ')}`} end={c && `${big(c.people)} жителей`} onClick={() => setOpen(true)} />
  return <div class="choice"><label class="find"><Search size={18} /><input autoFocus placeholder="Найти страну" aria-label="Найти страну" value={q} onInput={e => setQ(e.currentTarget.value)} /></label>{(all ?? []).filter(x => !skip.includes(x.cc) && n(x.name).includes(n(q))).slice(0, q ? 40 : 12).map(x => <Row key={x.cc} title={x.name} sub={x.mob.join(', ')} end={big(x.people)} go={false} onClick={() => { set(x.cc); setOpen(false); setQ('') }} />)}</div>
}
function TownChoice({ cc, v, set }: { cc: string; v: Town | null | undefined; set: (t: Town | null) => void }) {
  const [q, setQ] = useState(''), l = useAsk(() => sim.ispTowns(cc, q), [cc, q])
  return <><label class="find"><Search size={18} /><input placeholder="Другой город" aria-label="Найти город" value={q} onInput={e => setQ(e.currentTarget.value)} /></label><div class="tags">{(l ?? []).slice(0, q ? 12 : 9).map(t => <button type="button" key={t.nm + t.lat} class={v && v.lat === t.lat ? 'on' : ''} onClick={() => { feel('tap'); set(t) }}>{t.nm}</button>)}{l && !l.length && <p class="note">Такого города нет в списке. Можно начать с пустой сети и поставить вышку на карте.</p>}</div></>
}
/** The best town for the first network: not the most expensive capital, but a place with enough people. */
const advised = (l: Town[] | null) => l?.find(t => t.people < 900000 && t.people > 60000) ?? l?.[0] ?? null

export function New() {
  const info = use(isp, s => s.info), [nm, setNm] = useState(() => NAMES[Math.floor(Math.random() * NAMES.length)]), [col, setCol] = useState(COLOURS[(info?.brands.length ?? 0) % COLOURS.length]), [sign, setSign] = useState(() => Math.floor(Math.random() * 4)), [kind, setKind] = useState<Kind>('b'), [cc, setCc] = useState(here), [ready, setReady] = useState(true), [town, setTown] = useState<Town | null>(null), [busy, setBusy] = useState(false)
  const l = useAsk(() => sim.ispTowns(cc), [cc]), t = town ?? advised(l)
  const start = async () => { setBusy(true); try { const i = await run(sim.ispCreate({ nm, col, sign, mob: kind !== 'h', home: kind !== 'm', cc, town: ready ? t : null }), 'build'); choose(i, cc); nav.close(); toast(ready ? 'Сеть работает. Первые клиенты придут в ближайшие минуты' : 'Компания создана. Обведите район или нажмите на карту, чтобы поставить вышку', 'ok') } catch { toast('Не получилось создать компанию, попробуйте ещё раз', 'bad'); setBusy(false) } }
  return <><Head icon={RadioTower} title={info?.brands.length ? 'Новый бренд' : 'Мой провайдер'} sub="Всё можно изменить потом, бюджет бесконечный" /><div class="body">
    <div class="brand"><Logo sign={sign} col={col} size={64} /><label class="find grow"><input aria-label="Название" maxLength={22} value={nm} onInput={e => setNm(e.currentTarget.value)} /></label></div>
    <Seg label="Что предлагаем" items={[['m', 'Мобильная'], ['h', 'Дом'], ['b', 'Оба сразу']]} v={kind} on={v => setKind(v)} />
    <Section title="Страна"><CountryChoice cc={cc} set={c => { setCc(c); setTown(null) }} /></Section>
    <Toggle on={ready} set={setReady} hint={ready ? 'Вышки и тарифы готовы, первые клиенты придут за минуты' : 'Пустая сеть: всё построите сами'}>Начать с готовой сети в городе</Toggle>
    {ready && <Section title="Город" end={t ? `${t.nm}, ${big(t.people)} жителей` : ''}><TownChoice key={cc} cc={cc} v={t} set={setTown} /></Section>}
    <Section title="Знак и цвет"><Look sign={sign} col={col} set={(s, c) => { setSign(s); setCol(c) }} /></Section>
  </div><div class="foot"><Btn tone="main" icon={ArrowRight} disabled={busy || !nm.trim() || (ready && !t)} onClick={() => void start()} hint={ready && t ? `${t.nm}: сеть заработает сразу` : 'Карта откроется пустой'}>{busy ? 'Запускаем…' : 'Запустить'}</Btn></div></>
}
export function Look({ sign, col, set }: { sign: number; col: string; set: (s: number, c: string) => void }) { return <><div class="swatches">{COLOURS.map((c, i) => <button type="button" key={c} aria-label={`Цвет ${i + 1}`} aria-pressed={c === col} style={{ background: c }} onClick={() => { feel('tap'); set(sign, c) }}>{c === col && <Check size={20} />}</button>)}</div><div class="signs">{SIGNS.map((I, i) => <button type="button" key={i} aria-label={`Знак ${i + 1}`} aria-pressed={i === sign} onClick={() => { feel('tap'); set(i, col) }}><I size={24} /></button>)}</div></> }

export function Enter() {
  const info = use(isp, s => s.info), b = info?.brands.find(x => x.i === isp.v.b), [cc, setCc] = useState(''), [town, setTown] = useState<Town | null>(null), [ready, setReady] = useState(true), l = useAsk(() => (cc ? sim.ispTowns(cc) : Promise.resolve([])), [cc]), t = town ?? advised(l), [busy, setBusy] = useState(false); if (!b) return null
  return <><Head title="Новая страна" sub={`${b.nm} выйдет на ещё один рынок`} /><div class="body"><CountryChoice cc={cc} set={c => { setCc(c); setTown(null) }} skip={b.lands.map(x => x.cc)} />{!cc && <p class="note">У каждой страны свои операторы, частоты, цены и привычки. Нажмите на строку выше, чтобы выбрать.</p>}
    {cc && <><Toggle on={ready} set={setReady}>Начать с готовой сети в городе</Toggle>{ready && <Section title="Город" end={t?.nm}><TownChoice key={cc} cc={cc} v={t} set={setTown} /></Section>}</>}</div>
    <div class="foot"><Btn tone="main" icon={ArrowRight} disabled={!cc || busy} onClick={() => { setBusy(true); void run(sim.ispEnter(b.i, cc, ready ? t : null), 'build').then(() => { choose(b.i, cc); nav.close() }) }}>{busy ? 'Запускаем…' : 'Выйти на рынок'}</Btn></div></>
}
/** Brands and countries of the player. */
export function Setup() {
  const info = use(isp, s => s.info), land = useLand(), b = info?.brands.find(x => x.i === isp.v.b), [sure, setSure] = useState(''); if (!info || !b || !land) return null
  return <><Head title="Мои компании" sub="Бренды, страны и внешний вид" /><div class="body">
    {info.brands.map(x => <Section key={x.i} title={x.nm} end={x.mob && x.home ? 'мобильная связь и дом' : x.mob ? 'мобильная связь' : 'домашний интернет'}>{x.lands.map(q => <button type="button" class={`row ${x.i === b.i && q.cc === land.cc ? 'sel' : ''}`} key={q.cc} onClick={() => { feel('tap'); sfx('tap'); choose(x.i, q.cc); nav.close() }}><Logo sign={x.sign} col={x.col} size={36} /><span class="grow"><b>{q.name}</b><small>вышек {q.st}, районов {q.zn}{q.faults ? `, аварий ${q.faults}` : ''}</small></span><span class="end">{people(q.now.all)}</span></button>)}</Section>)}
    <div class="acts pair"><Btn icon={Flag} onClick={() => go('enter')}>Новая страна</Btn><Btn icon={Plus} onClick={() => go('new')}>Новый бренд</Btn></div>
    <Section title={`Изменить «${b.nm}»`}><label class="find"><input aria-label="Название бренда" maxLength={22} value={b.nm} onChange={e => void run(sim.ispBrand(b.i, { nm: e.currentTarget.value }))} /></label><Look sign={b.sign} col={b.col} set={(sign, col) => void run(sim.ispBrand(b.i, { sign, col }), 'tap')} /></Section>
    {(!b.mob || !b.home) && <Btn icon={Plus} hint={b.mob ? 'Готовые тарифы появятся сразу, останется обвести район' : 'Готовые тарифы появятся сразу, останется поставить вышки'} onClick={() => void run(sim.ispBrand(b.i, b.mob ? { home: true } : { mob: true }), 'award').then(() => toast(b.mob ? 'Теперь вы проводите и домашний интернет' : 'Теперь вы и мобильный оператор', 'ok'))}>{b.mob ? 'Добавить домашний интернет' : 'Добавить мобильную связь'}</Btn>}
    <Section title="Сроки стройки"><Toggle on={info.real} set={v => void run(sim.ispReal(v), 'tap')} hint={info.real ? 'Стройка занимает недели и месяцы. Уже начатое не меняется' : 'Сейчас по-игровому: мачта до 6 часов, оптика до суток'}>Реалистичные сроки</Toggle></Section>
    {sure ? <div class="slot"><b>{sure === 'land' ? `Уйти из страны: ${land.name}?` : `Закрыть «${b.nm}» совсем?`}</b><small>Вышки, клиенты и статистика исчезнут. Вернуть их нельзя.</small><div class="acts pair"><Btn onClick={() => setSure('')}>Оставить</Btn><Btn tone="bad" onClick={() => { void run(sim.ispClose(b.i, sure === 'land' ? land.cc : ''), 'off').then(() => { nav.close(); void M.v?.home() }) }}>Закрыть</Btn></div></div>
      : <div class="acts pair">{b.lands.length > 1 && <Btn tone="quiet" icon={Trash2} onClick={() => setSure('land')}>Уйти из страны</Btn>}<Btn tone="quiet" icon={Trash2} onClick={() => setSure('all')}>Закрыть бренд</Btn></div>}
  </div></>
}
