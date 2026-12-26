import { Bug, FlaskConical, Globe, HeartPulse, Layers, LayoutGrid, LocateFixed, Swords, Wrench } from 'lucide-preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { feel, live, nav, sfx, sim, ui } from '../../app/client'
import { use } from '../../app/store'
import { SEC } from '../../lab/data'
import type { Sec } from '../../lab/types'
import { Btn, gameNow, IconBtn, Num, useTick, type IconT } from '../kit'
import { fine, Logo, SEC_ICON, usd } from './kit'
import { RAMP, TEXT, WorldMap } from './map'
import { closeLab, go, lab, refresh, root, run, W } from './state'

const wide = () => window.innerWidth > window.innerHeight
export function LabView() {
  const box = useRef<HTMLDivElement>(null), s = use(lab, v => v), stack = use(ui, u => u.stack), [leg, setLeg] = useState(['', ''])
  useEffect(() => {
    const m = new WorldMap(box.current!); W.v = m; m.onLegend = (a, b) => setLeg([a, b]); m.onTap = cc => { if (!cc) { if (ui.v.stack.length) ui.set({ stack: [] }); return } feel('tap'); sfx('tap'); root('land', { cc }); m.show(cc) }; lay(); m.home('DE', true); void refresh().then(() => m.sync())
    const seen = () => document.visibilityState === 'visible', t = setInterval(() => { if (seen()) void refresh() }, 1000), u = setInterval(() => { if (seen()) void m.sync() }, 2500), size = () => { m.resize(); lay() }; window.addEventListener('resize', size); return () => { clearInterval(t); clearInterval(u); window.removeEventListener('resize', size); m.stop(); if (W.v === m) W.v = null }
  }, [])
  const top = stack[stack.length - 1], cc = top?.k === 'lab' ? top.cc ?? '' : ''; useEffect(() => { if (W.v) { W.v.mark = cc; setTimeout(lay, 40) } }, [cc, stack.length, s.info?.list.length, s.info?.n]); useEffect(() => { void W.v?.sync() }, [s.layer, s.of])
  const i = s.info, sick = i?.list.reduce((a, v) => a + v.n, 0) ?? 0, of = s.layer === 'sec' ? SEC[s.of as Sec]?.n : i?.list.find(v => v.i === s.of)?.nm
  return <div class="lab"><div class="flat" ref={box} aria-label="Плоская карта мира: вирусы и ущерб" />
    <div class="lab-top"><button type="button" class="lab-n" aria-label="Больные устройства" onClick={() => { feel('tap'); go('list') }}><Num v={sick} f={fine} class="numeral" /><small>устройств больны</small></button><button type="button" class="lab-n right" aria-label="Ущерб" onClick={() => { feel('tap'); go('life') }}><Num v={i?.now ?? 0} f={usd} class="numeral" /><small>ущерб в час</small></button></div>
    <div class="lab-side"><IconBtn icon={Layers} label="Что показать на карте" class="glass" onClick={() => go('layers')} /><IconBtn icon={LocateFixed} label="Показать весь мир" class="glass" onClick={() => W.v?.home('DE')} /></div>
    {!stack.length && <div class="lab-leg"><b>{TEXT[s.layer].n}{of ? `: ${of}` : ''}</b><i style={{ background: `linear-gradient(90deg,${RAMP[s.layer].join()})` }} /><span><em>{leg[0]}</em><em>{leg[1]}</em></span></div>}
    <Dock /></div>
}
/** The map keeps its middle in the free part of the screen. */
function lay() { const st = ui.v.stack.length, H = window.innerHeight, Wd = window.innerWidth, sheet = document.querySelector<HTMLElement>('.sheet'), dock = document.querySelector<HTMLElement>('.lab-dock'); W.v?.setPad(wide() ? { l: st ? 0 : (dock?.offsetWidth ?? 320) + 8, r: st ? Math.min(420, Wd * 0.52) : 0, t: 0, b: 0 } : { l: 0, r: 0, t: 74, b: st ? Math.min(sheet?.offsetHeight ?? 0, H * 0.6) : (dock?.offsetHeight ?? 190) - 24 }) }
function Dock() {
  const world = use(live, v => v.slow?.incidents.filter(i => !i.start && !i.atk?.me).length ?? 0), i = use(lab, s => s.info); useTick(1000); const now = gameNow(), own = i?.list.filter(v => v.by < 0) ?? [], far = i?.list.filter(v => v.by >= 0) ?? [], ops = i?.ops.filter(o => !o.end) ?? [], hits = i?.hits ?? [], ready = own.find(v => !v.fired && !v.ph.k.startsWith('k')), first = i?.first[0], wild = far.find(v => v.sig > now)
  const act: { icon: IconT; nm: string; hint: string; run: () => void } = !own.length ? { icon: FlaskConical, nm: 'Собрать вирус', hint: 'Готовый рецепт или свой набор свойств', run: () => root('new') } : ready ? { icon: Bug, nm: `«${ready.nm}»: действовать`, hint: `Ждут команды: ${fine(ready.n)}`, run: () => { feel('heavy'); void run(sim.labAct(ready.i, 'fire'), 'alarm') } } : wild && wild.n > 1e5 ? { icon: Bug, nm: `Остановить «${wild.nm}»`, hint: `Чужой вирус, больны ${fine(wild.n)}`, run: () => go('vir', { id: wild.i }) } : first && first.usd > 5e7 && !/^[vo]/.test(first.i) ? { icon: Wrench, nm: 'Что чинить первым', hint: `${first.nm}: ${usd(first.usd)} в час`, run: () => go('first') } : { icon: Bug, nm: `Следить за «${own[0].nm}»`, hint: `${own[0].ph.n}, больны ${fine(own[0].n)}`, run: () => go('vir', { id: own[0].i }) }
  return <div class="lab-dock dock">{(own.length + far.length + ops.length + hits.length > 0) && <div class="chips">
    {[...own, ...far].slice(0, 8).map(v => <button type="button" key={v.i} class="chip vir" onClick={() => { feel('tap'); go('vir', { id: v.i }) }}><Logo sign={v.sign} col={v.col} size={36} /><b>{v.nm}</b><small>{v.by >= 0 ? 'Чужой. ' : ''}{v.ph.n}</small><span>больны <b>{fine(v.n)}</b>{v.rate >= 1 && `, +${fine(v.rate)} в час`}</span></button>)}
    {ops.map(o => { const I = SEC_ICON[o.sec]; return <button type="button" key={o.i} class={`chip ${o.over ? 'warn' : 'bad'} atk`} onClick={() => { feel('tap'); go('op', { id: o.i }) }}><b><I size={16} /> Удар: {SEC[o.sec].n.toLowerCase()}</b><small>{o.over ? 'Отбита, восстанавливают' : o.stageN}</small><span>потери <b>{usd(o.now)}</b> в час</span></button> })}
    {hits.map(h => <button type="button" key={h.id} class={`chip ${h.over ? 'warn' : 'bad'} atk`} onClick={() => { feel('tap'); nav.open({ k: 'inc', id: h.id }) }}><b>{h.nm || h.title}</b><small>{h.over ? 'Отбита, восстанавливают' : h.stage}</small><span>без связи <b>{fine(h.people)}</b></span></button>)}</div>}
    <Btn icon={act.icon} tone="main" class="big" hint={act.hint} onClick={act.run} sound={false}>{act.nm}</Btn>
    <nav><Tab icon={Globe} name="Весь мир" on={closeLab} n={world} /><Tab icon={Bug} name="Вирусы" on={() => go('list')} /><Tab icon={Swords} name="Атаки" on={() => go('atks')} n={ops.length + hits.length} /><Tab icon={HeartPulse} name="Ущерб" on={() => go('life')} /><Tab icon={LayoutGrid} name="Ещё" on={() => go('more')} /></nav></div>
}
function Tab({ icon: I, name, on, n = 0 }: { icon: IconT; name: string; on: () => void; n?: number }) { return <button type="button" onClick={() => { feel('tap'); sfx('tap'); on() }}><I size={24} strokeWidth={1.9} /><span>{name}</span>{n > 0 && <em>{n}</em>}</button> }
