import { BookOpen, Bug, ChartArea, ChartSpline, FlaskConical, HeartPulse, Layers as LayersIcon, LayoutGrid, ListOrdered, MessageCircle, Newspaper, ReceiptText, Settings2, Swords, Zap } from 'lucide-preact'
import { feel, nav, sfx } from '../../app/client'
import { use } from '../../app/store'
import { SEC, SECS } from '../../lab/data'
import { Head, Row, Section, type IconT } from '../kit'
import { Pick, SEC_ICON } from './kit'
import { RAMP, TEXT } from './map'
import { go, lab, paint, useInfo, type Layer, type Page } from './state'

export function Layers() {
  const { layer, of, info } = use(lab, s => s), l = info?.list ?? []
  return <><Head icon={LayersIcon} title="Что показать на карте" /><div class="body"><Pick one items={(['inf', 'prot', 'dmg'] as Layer[]).map(k => ({ k, n: TEXT[k].n, x: TEXT[k].x, on: layer === k, set: () => paint(k, k === 'dmg' ? '' : of && of.startsWith('v') ? of : '') }))} />
    {(layer === 'inf' || layer === 'prot') && l.length > 0 && <Section title="Какой вирус"><div class="tags"><button type="button" class={of ? '' : 'on'} onClick={() => { feel('tap'); paint(layer) }}>Все сразу</button>{l.map(v => <button type="button" key={v.i} class={of === v.i ? 'on' : ''} onClick={() => { feel('tap'); paint(layer, v.i) }}>{v.nm}</button>)}</div></Section>}
    <Section title="Одна сфера жизни"><Pick one two items={SECS.map(s => ({ k: s, n: SEC[s].n, I: SEC_ICON[s], on: layer === 'sec' && of === s, set: () => paint('sec', s) }))} /></Section><p class="note">Карта цветная там, где есть что показать: от тёмного к светлому <i class="ramp" style={{ background: `linear-gradient(90deg,${RAMP[layer].join()})` }} />. Нажмите на страну, чтобы узнать подробности.</p></div></>
}
const LIST: [Page, string, IconT][] = [['new', 'Собрать вирус', FlaskConical], ['list', 'Все вирусы', Bug], ['cmp', 'Сравнение', ChartSpline], ['atks', 'Ваши атаки', Swords], ['life', 'Последствия', HeartPulse], ['first', 'Что чинить', ListOrdered], ['bills', 'Счёт', ReceiptText], ['loss', 'Ущерб подробно', ChartArea], ['layers', 'Слои карты', LayersIcon], ['how', 'Как это устроено', BookOpen]]
export function More() {
  const i = useInfo(), n: Partial<Record<Page, number>> = { list: i?.list.length, atks: (i?.hits.length ?? 0) + (i?.ops.filter(o => !o.end).length ?? 0), first: i?.n }
  return <><Head icon={LayoutGrid} title="Ещё" /><div class="body"><div class="menu">{LIST.map(([p, t, I]) => <button type="button" key={p} onClick={() => { feel('tap'); sfx('tap'); go(p) }}><I size={26} strokeWidth={1.8} /><span>{t}</span>{!!n[p] && <em>{n[p]}</em>}</button>)}<button type="button" onClick={() => nav.open({ k: 'news' })}><Newspaper size={26} strokeWidth={1.8} /><span>Новости</span></button><button type="button" onClick={() => nav.open({ k: 'people' })}><MessageCircle size={26} strokeWidth={1.8} /><span>Что пишут люди</span></button></div>
    <Row icon={Settings2} title="Как часто нападают другие" sub="Чужие вирусы и атаки в настройках мира" onClick={() => nav.open({ k: 'world' })} /><Row icon={Zap} title="Хаос" sub="Обычные поломки по вашему желанию" onClick={() => nav.open({ k: 'chaos' })} /></div></>
}
export function How() {
  return <><Head icon={BookOpen} title="Как это устроено" /><div class="body read-l">
    <Section title="Вирус"><p>Вирус в игре это набор свойств, как карточка в настольной игре. Настоящей программы за ним нет, и телефон никого не заражает.</p><p>В каждой стране своё число телефонов, компьютеров, серверов, умных вещей и терминалов. Каждый путь достаёт только часть из них. Письма открывают в рабочие часы, сообщения вечером, а дыре в программах всё равно, который час.</p><p>Чем больше шума, тем раньше вирус заметят. Потом выходит лекарство, закрывают дыру, отключают центр управления. Богатые страны лечатся быстрее.</p></Section>
    <Section title="Атака"><p>Каждая атака проходит этапы: подозрительная активность, проникновение, распространение, ущерб, восстановление. Защитники отвечают, когда заметят. Если они находят след, в следующий раз ответ придёт быстрее.</p></Section>
    <Section title="Последствия"><p>У страны есть двенадцать сфер. Каждая по-своему зависит от связи, устройств, сайтов и других сфер: без банка не проходят карты, без карт стоят магазины.</p><p>У сфер есть запасы: наличные, бумага, рации. Сначала они спасают, потом кончаются, и потери растут.</p><p>Деньги считаются просто: сколько страна зарабатывает в час, какая часть этого держится на сфере, сколько из неё стоит и который там час. Ночью офисы и так закрыты.</p></Section>
    <Section title="Что здесь точно, а что нет"><p>Население, доходы стран, число серверов и пассажиров взяты из открытых данных Всемирного банка. Доли сфер, запасы и скорости вирусов придумала и подобрала игра, чтобы было похоже на правду.</p></Section></div></>
}
