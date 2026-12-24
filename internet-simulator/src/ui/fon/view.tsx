import { ChartSpline, ChevronDown, CircleArrowUp, Globe, Hammer, Layers, LayoutGrid, LocateFixed, Smartphone, SlidersHorizontal, Wrench } from 'lucide-preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { feel, live, sfx, sim, toast, ui } from '../../app/client'
import { use } from '../../app/store'
import { big, duration, int, plural } from '../../sim/format'
import { Logo } from '../isp/kit'
import { Btn, gameNow, IconBtn, Num, useTick } from '../kit'
import { fine, part } from './kit'
import { RAMP, TEXT, WorldMap } from './map'
import { closeFon, fon, go, refresh, root, run, W } from './state'

const wide = () => window.innerWidth > window.innerHeight
export function FonView() {
  const box = useRef<HTMLDivElement>(null), s = use(fon, v => v), stack = use(ui, u => u.stack), [leg, setLeg] = useState(['', '', ''])
  useEffect(() => {
    const m = new WorldMap(box.current!); W.v = m; m.onLegend = (a, b, v) => setLeg([a, b, v]); m.onTap = cc => { if (!fon.v.info?.on) { root('new'); return } if (!cc) { if (ui.v.stack.length) ui.set({ stack: [] }); return } feel('tap'); sfx('tap'); root('land', { cc }); m.show(cc) }; lay(); let first = true
    const go1 = async () => { await refresh(); if (first && fon.v.info?.on) { first = false; lay(); m.home(fon.v.info.hq, true) } }; void go1().then(() => m.sync()); if (!fon.v.info?.on) m.home('DE', true)
    const t = setInterval(() => { if (document.visibilityState === 'visible') void go1() }, 1000), u = setInterval(() => { if (document.visibilityState === 'visible') void m.sync() }, 3000), size = () => { m.resize(); lay() }; window.addEventListener('resize', size); return () => { clearInterval(t); clearInterval(u); window.removeEventListener('resize', size); m.stop(); if (W.v === m) W.v = null }
  }, [])
  const top = stack[stack.length - 1], cc = top?.k === 'fon' ? top.cc ?? '' : ''; useEffect(() => { if (W.v) { W.v.mark = cc; setTimeout(lay, 40) } }, [cc, stack.length, s.info?.on]); useEffect(() => { void W.v?.sync() }, [s.layer])
  const i = s.info
  return <div class="isp fon"><div class="flat" ref={box} aria-label="Плоская карта мира с вашими телефонами" />
    <div class="isp-top">{i?.on ? <><button type="button" class="isp-id" aria-label="Моя марка" onClick={() => { feel('tap'); go('setup') }}><Logo sign={i.sign} col={i.col} /><span><b>{i.nm}</b><small>{i.os}<ChevronDown size={15} /></small></span></button><button type="button" class="isp-n" aria-label="Включённые телефоны, график" onClick={() => { feel('tap'); go('metric', { key: 'on' }) }}><Num v={i.now.on} f={fine} class="numeral" /><small>{plural(i.now.on < 1e6 ? Math.floor(i.now.on) : 5, 'телефон включён', 'телефона включены', 'телефонов включены')}</small></button></> : <button type="button" class="isp-id" onClick={() => { feel('tap'); root('new') }}><Logo sign={3} col="#33454f" /><span><b>Мои смартфоны</b><small>Создайте свою марку</small></span></button>}</div>
    <div class="isp-side"><IconBtn icon={Layers} label="Что показать на карте" class="glass" onClick={() => go('layers')} />{i?.on && <IconBtn icon={LocateFixed} label="Показать родную страну" class="glass" onClick={() => W.v?.home(i.hq)} />}{i?.on && <IconBtn icon={SlidersHorizontal} label="Настройки телефонов" class="glass" onClick={() => go('config')} />}</div>
    {!stack.length && i?.on && <div class="isp-leg fon-leg"><b>{TEXT[s.layer].n}</b>{s.layer === 'upd' && leg[2] && <span>{leg[2]}</span>}<i style={{ background: `linear-gradient(90deg,${RAMP[s.layer].join()})` }} /><span><em>{leg[0]}</em><em>{leg[1]}</em></span></div>}
    {i && !i.ready && <div class="isp-calc">Считаем, что было без вас… {int(i.part * 100)}%</div>}<Dock /></div>
}
/** The map keeps its middle in the free part of the screen. */
function lay() { const st = ui.v.stack.length, H = window.innerHeight, Wd = window.innerWidth, sheet = document.querySelector<HTMLElement>('.sheet'), dock = document.querySelector<HTMLElement>('.isp-dock'); W.v?.setPad(wide() ? { l: st ? 0 : (dock?.offsetWidth ?? 320) + 8, r: st ? Math.min(420, Wd * 0.52) : 0, t: 0, b: 0 } : { l: 0, r: 0, t: 74, b: st ? Math.min(sheet?.offsetHeight ?? 0, H * 0.6) : (dock?.offsetHeight ?? 190) - 24 }) }
function Dock() {
  const world = use(live, v => v.slow?.incidents.filter(i => !i.start).length ?? 0), i = use(fon, s => s.info); useTick(1000); const now = gameNow()
  if (!i?.on) return <div class="isp-dock dock"><Btn icon={Smartphone} tone="main" class="big" hint="Название, страна и первые телефоны: меньше минуты" onClick={() => root('new')}>Создать марку</Btn><nav><Tab icon={Globe} name="Весь мир" on={closeFon} n={world} /></nav></div>
  const wait = i.crises.filter(c => !c.start), ready = i.upds.find(u => u.state === 'ready'), going = i.upds.find(u => (u.state === 'live' || u.state === 'hold') && u.have / Math.max(1, u.want) < 0.97), making = i.upds.filter(u => u.state === 'build'), soon = i.mods.filter(m => m.at > now), c = wait[0]
  const act = c ? { icon: Wrench, nm: c.k === 'bug' ? 'Остановить и исправить' : c.k === 'hw' ? 'Отозвать партию' : c.k === 'vuln' ? 'Сделать заплатку' : 'Починить', hint: `${c.nm}${c.devices > 1 ? `, телефонов ${big(c.devices)}` : ''}`, run: () => { feel('heavy'); void run(sim.fonFix(c.i), 'fix') } }
    : ready ? { icon: CircleArrowUp, nm: `Выпустить ${i.os} ${ready.ver}`, hint: `Ждут ${big(ready.want)} телефонов`, run: () => root('upd', { id: ready.i }) } : going ? { icon: CircleArrowUp, nm: 'Следить за обновлением', hint: `${i.os} ${going.ver}: обновились ${part(going.have / Math.max(1, going.want))}`, run: () => root('upd', { id: going.i }) } : { icon: Hammer, nm: 'Собрать обновление', hint: 'Новые функции, защита и исправления', run: () => root('build') }
  return <div class="isp-dock dock">{(i.crises.length > 0 || going || making.length > 0 || soon.length > 0) && <div class="chips">
    {i.crises.map(x => <button type="button" key={x.i} class={`chip ${x.start ? 'warn' : 'bad'}`} onClick={() => { feel('tap'); go('faults') }}><b>{x.nm}</b><small>{x.start ? `Чиним, осталось ${duration(Math.max(0, x.end - now))}` : 'Ждёт вашего решения'}</small><span>{x.devices > 1 ? <>телефонов <b>{big(x.devices)}</b></> : x.why}</span>{!!x.start && <u><i style={{ transform: `scaleX(${Math.min(1, (now - x.start) / Math.max(1, x.end - x.start))})` }} /></u>}</button>)}
    {going && <button type="button" class="chip" onClick={() => { feel('tap'); go('upd', { id: going.i }) }}><b>{i.os} {going.ver}: {part(going.have / Math.max(1, going.want))}</b><small>{going.state === 'hold' ? 'На паузе' : `Ставят ${big(going.ps * 60)} в минуту`}</small><u><i style={{ transform: `scaleX(${going.have / Math.max(1, going.want)})` }} /></u></button>}
    {making.map(u => <button type="button" key={u.i} class="chip" onClick={() => { feel('tap'); go('upd', { id: u.i }) }}><b>Готовим {i.os} {u.ver}</b><small>Осталось {duration(Math.max(0, u.at - now))}</small><u><i style={{ transform: `scaleX(${Math.min(1, (now - u.from) / Math.max(1, u.at - u.from))})` }} /></u></button>)}
    {soon.map(m => <button type="button" key={m.i} class="chip" onClick={() => { feel('tap'); go('model', { id: m.i }) }}><b>{m.nm}</b><small>В магазинах через {duration(m.at - now)}</small><u><i style={{ transform: `scaleX(${Math.min(1, (now - m.from) / Math.max(1, m.at - m.from))})` }} /></u></button>)}</div>}
    <Btn icon={act.icon} tone="main" class="big" hint={act.hint} onClick={act.run} sound={false}>{act.nm}</Btn>
    <nav><Tab icon={Globe} name="Весь мир" on={closeFon} n={world} /><Tab icon={ChartSpline} name="Сводка" on={() => go('sum')} /><Tab icon={CircleArrowUp} name="Обновления" on={() => go('upds')} n={ready ? 1 : 0} /><Tab icon={Smartphone} name="Модели" on={() => go('models')} /><Tab icon={LayoutGrid} name="Ещё" on={() => go('more')} n={i.crises.length} /></nav></div>
}
function Tab({ icon: I, name, on, n = 0 }: { icon: typeof Globe; name: string; on: () => void; n?: number }) { return <button type="button" onClick={() => { feel('tap'); sfx('tap'); on() }}><I size={24} strokeWidth={1.9} /><span>{name}</span>{n > 0 && <em>{n}</em>}</button> }
void toast
