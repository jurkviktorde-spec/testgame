import { ArrowRight, CircleArrowUp, Coins, Flag, Globe2, History, Layers, MessageCircle, Settings, SlidersHorizontal, Smartphone, Trash2, TrendingUp, Wrench } from 'lucide-preact'
import { useState } from 'preact/hooks'
import { feel, nav, sim, toast } from '../../app/client'
import { PRESET } from '../../fon/data'
import { Btn, Head, Row, Section, Seg, Toggle, useAsk } from '../kit'
import { COLOURS, Logo } from '../isp/kit'
import { Look } from '../isp/start'
import { fine, Phone } from './kit'
import { TEXT } from './map'
import { fon, go, type Layer, run, useInfo, W } from './state'

const NAMES = ['Комета', 'Рысь', 'Нова', 'Плюм', 'Грань', 'Кедр', 'Океан', 'Пиксар', 'Вершина', 'Луч'].filter(n => n !== 'Пиксар'), OSES = ['Орбита', 'Ясно', 'Ветер', 'Тихо', 'Небо']
const here = () => { try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone.split('/').pop()!; return ({ Berlin: 'DE', Vienna: 'AT', Zurich: 'CH', Moscow: 'RU', Kyiv: 'UA', Kiev: 'UA', Warsaw: 'PL', Paris: 'FR', London: 'GB', Almaty: 'KZ', New_York: 'US' } as Record<string, string>)[z] ?? 'DE' } catch { return 'DE' } }
export function New() {
  const [nm, setNm] = useState(() => NAMES[Math.floor(Math.random() * NAMES.length)]), [os, setOs] = useState(() => OSES[Math.floor(Math.random() * OSES.length)]), [col, setCol] = useState(COLOURS[Math.floor(Math.random() * 6)]), [sign, setSign] = useState(() => 3 + Math.floor(Math.random() * 5)), [ready, setReady] = useState<'y' | 'n'>('y'), [hq, setHq] = useState(here), [busy, setBusy] = useState(false), all = useAsk(() => sim.fonCountries(), []), [q, setQ] = useState('')
  const start = async () => { setBusy(true); await run(sim.fonCreate({ nm, col, sign, os, hq, ready: ready === 'y' }), 'award'); W.v?.home(hq); nav.close(); toast(ready === 'y' ? `${os} 4.0 готова. Выпустите её для людей` : 'Первые покупатели уже идут', 'ok') }
  return <><Head icon={Smartphone} title="Моя марка телефонов" sub="Всё можно изменить потом, бюджет бесконечный" /><div class="body">
    <div class="hero-ph"><Phone sp={PRESET.top.sp} col={3} h={168} os={os} acc={col} /><div class="grow col-g"><label class="find"><input aria-label="Название марки" maxLength={18} value={nm} onInput={e => setNm(e.currentTarget.value)} /></label><label class="find"><input aria-label="Название системы" maxLength={16} value={os} onInput={e => setOs(e.currentTarget.value)} /></label><small>Марка и её система</small></div></div>
    <Section title="С чего начать"><Seg label="Старт" items={[['y', 'Известная марка'], ['n', 'С нуля']]} v={ready} on={setReady} /><p class="note">{ready === 'y' ? 'Миллионы телефонов уже у людей в 60 странах, а новая версия системы ждёт выпуска.' : 'Один телефон и одна страна. Первые покупатели придут через несколько минут.'}</p></Section>
    <Section title="Родная страна" end={all?.find(c => c.cc === hq)?.name}><label class="find"><input placeholder="Найти страну" aria-label="Найти страну" value={q} onInput={e => setQ(e.currentTarget.value)} /></label><div class="tags">{(all ?? []).filter(c => (q ? c.name.toLowerCase().replaceAll('ё', 'е').includes(q.toLowerCase().replaceAll('ё', 'е')) : ['DE', 'RU', 'UA', 'KZ', 'US', 'CN', 'IN', 'JP', 'TR'].includes(c.cc))).slice(0, 12).map(c => <button type="button" key={c.cc} class={c.cc === hq ? 'on' : ''} onClick={() => { feel('tap'); setHq(c.cc) }}>{c.name}</button>)}</div></Section>
    <Section title="Знак и цвет"><Look sign={sign} col={col} set={(s, c) => { setSign(s); setCol(c) }} /></Section>
  </div><div class="foot"><Btn tone="main" icon={ArrowRight} disabled={busy || !nm.trim() || !os.trim()} onClick={() => void start()}>{busy ? 'Запускаем…' : 'Начать'}</Btn></div></>
}
export function Setup() {
  const i = useInfo(), [sure, setSure] = useState(false); if (!i) return null
  return <><Head icon={Settings} title="Моя марка" sub={`Система ${i.os}`} /><div class="body"><div class="brand"><Logo sign={i.sign} col={i.col} size={64} /><label class="find grow"><input aria-label="Название марки" maxLength={18} value={i.nm} onChange={e => void run(sim.fonSet({ nm: e.currentTarget.value }), 'tap')} /></label></div><label class="find"><input aria-label="Название системы" maxLength={16} value={i.os} onChange={e => void run(sim.fonSet({ os: e.currentTarget.value }), 'tap')} /></label><Look sign={i.sign} col={i.col} set={(sign, col) => void run(sim.fonSet({ sign, col }), 'tap')} />
    <Toggle on={i.real} set={real => void run(sim.fonSet({ real }), 'tap')} hint={i.real ? 'Новый телефон готовят около года, большое обновление недели' : 'Сейчас по-игровому: телефон за часы, обновление за минуты и часы'}>Реалистичные сроки</Toggle>
    {sure ? <div class="slot"><b>Закрыть «{i.nm}» совсем?</b><small>Модели, продажи, обновления и статистика исчезнут. Вернуть их нельзя.</small><div class="acts pair"><Btn onClick={() => setSure(false)}>Оставить</Btn><Btn tone="bad" onClick={() => void run(sim.fonClose(), 'off').then(() => { nav.close() })}>Закрыть</Btn></div></div> : <Btn tone="quiet" icon={Trash2} onClick={() => setSure(true)}>Закрыть марку</Btn>}</div></>
}
export function More() {
  const i = useInfo(); if (!i) return null
  return <><Head title="Ещё" sub={i.nm} /><div class="body"><div class="col"><Row icon={SlidersHorizontal} title="Настройки на телефонах людей" sub="Реклама, батарея, экран, защита и другое" onClick={() => go('config')} /><Row icon={MessageCircle} title="Отзывы и жалобы" sub={`Жалоб в день: ${fine(i.now.compl)}`} onClick={() => go('people')} /><Row icon={Wrench} tone={i.crises.length ? 'bad' : ''} title="Неполадки и сервис" sub={i.crises.length ? i.crises[0].nm : 'Всё работает'} end={i.crises.length || undefined} onClick={() => go('faults')} /><Row icon={Globe2} title="Страны" sub="Реклама, цены и магазины" onClick={() => go('lands')} /><Row icon={Flag} title="Где продавать" onClick={() => go('sell')} /><Row icon={TrendingUp} title="Другие бренды" onClick={() => go('market', { cc: i.hq })} /><Row icon={Coins} title="Деньги" onClick={() => go('money')} /><Row icon={History} title="Что происходило" onClick={() => go('events')} /><Row icon={Settings} title="Название, знак и сроки" onClick={() => go('setup')} /></div></div></>
}
export function LayersPage() {
  const i = useInfo(), v = fon.v.layer; if (!i) return null
  return <><Head icon={Layers} title="Что показать на карте" /><div class="body"><div class="pick">{(Object.keys(TEXT) as Layer[]).map(k => <button type="button" key={k} class={v === k ? 'on' : ''} aria-pressed={v === k} onClick={() => { feel('tap'); fon.set({ layer: k }); void W.v?.sync(); nav.close() }}><b>{TEXT[k].n}</b><small>{TEXT[k].x}</small></button>)}</div><p class="note">Белые огоньки: в этом месте только что обновились или купили телефон.</p></div></>
}
export { CircleArrowUp }
