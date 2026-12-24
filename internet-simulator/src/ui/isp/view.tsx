import { ChartSpline, ChevronDown, Globe, Layers, LayoutGrid, LocateFixed, MapPinPlus, Pencil, SignalHigh, TagIcon, Truck, UsersRound, Wrench, X, Zap } from 'lucide-preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { feel, live, sfx, sim, toast, ui } from '../../app/client'
import { use } from '../../app/store'
import { big, duration, int, plural } from '../../sim/format'
import { SHADES } from '../../isp/shades'
import { Btn, gameNow, IconBtn, Num, useTick } from '../kit'
import { Logo, people, plus } from './kit'
import { FlatMap, type Hit } from './map'
import { at, closeIsp, go, isp, M, refresh, root, run } from './state'

const wide = () => window.innerWidth > window.innerHeight
export const LAYER_NAME: Record<string, string> = { sig: 'Уровень сигнала', g5: 'Покрытие 5G', g4: 'Покрытие 4G', g3: 'Покрытие 3G', g2: 'Покрытие 2G', speed: 'Скорость', load: 'Загрузка вышек', holes: 'Белые пятна', compl: 'Жалобы', rival: 'Покрытие конкурента', none: 'Только карта' }
const css = (c: number[]) => `rgb(${c[0]},${c[1]},${c[2]})`
export function legend(layer: string): [string, string][] {
  const S = SHADES; if (layer === 'sig') return [[css(S.sig[0]), 'Отличный'], [css(S.sig[1]), 'Хороший'], [css(S.sig[2]), 'Слабый'], [css(S.sig[3]), 'Только на улице']]
  if (layer === 'speed') return [[css(S.speed[0]), 'Больше 150 Мбит/с'], [css(S.speed[1]), 'От 60'], [css(S.speed[2]), 'От 20'], [css(S.speed[3]), 'От 5'], [css(S.speed[4]), 'Едва работает']]
  if (layer === 'load') return [[css(S.load[0]), 'Есть запас'], [css(S.load[1]), 'Плотно, больше 60%'], [css(S.load[2]), 'Переполнено, больше 85%']]
  if (layer === 'holes') return [[css(S.holes[0]), 'Живут люди, сигнала нет'], [css(S.holes[1]), 'Ловит только на улице']]; if (layer === 'compl') return [['rgb(255,145,71)', 'Чем ярче, тем больше жалоб']]
  if (layer === 'rival') return [[css(S.rival[0]), 'Есть 5G'], [css(S.rival[1]), 'Есть 4G или 2G']]; if (layer[0] === 'g') return [['#4F86E8', 'Чем ярче, тем сильнее сигнал']]; return []
}
export function IspView() {
  const box = useRef<HTMLDivElement>(null), s = use(isp, v => v), stack = use(ui, u => u.stack), [ok, setOk] = useState(false)
  useEffect(() => {
    const m = new FlatMap(box.current!); M.v = m; m.onHit = hit; void m.ready.then(() => { setOk(true); void m.home(true); void m.sync() }); const t = setInterval(() => { if (document.visibilityState !== 'visible') return; void refresh() }, 1000), u = setInterval(() => { if (document.visibilityState === 'visible' && !isp.v.draw) void m.sync() }, 3000), size = () => { m.resize(); lay() }
    window.addEventListener('resize', size); return () => { clearInterval(t); clearInterval(u); window.removeEventListener('resize', size); m.stop(); if (M.v === m) M.v = null }
  }, [])
  const top = stack[stack.length - 1], key = top?.k === 'isp' ? top.p + (top.id ?? '') + (top.lat ?? '') : ''
  useEffect(() => { void M.v?.sync() }, [s.layer, s.people, s.rival, s.b, s.cc])
  useEffect(() => { setTimeout(lay, 40); const m = M.v; if (!m) return; m.mark(top?.k === 'isp' && top.p === 'tower' ? top.id ?? 0 : 0); m.draft(top?.k === 'isp' && top.p === 'area' ? top.poly ?? null : null, top?.k === 'isp' && top.p === 'place' ? { lat: top.lat!, lon: top.lon! } : null); if (!(top?.k === 'isp' && top.p === 'holes')) m.holes([], String) }, [key, ok])
  const info = s.info, br = info?.brands.find(b => b.i === s.b), l = s.land
  return <div class="isp"><div class="flat" ref={box} aria-label="Плоская карта сети" />{!ok && <div class="flat-wait">Открываем карту…</div>}
    <div class="isp-top">{br && l ? <><button type="button" class="isp-id" aria-label="Сменить бренд или страну" onClick={() => { feel('tap'); go('setup') }}><Logo sign={br.sign} col={br.col} /><span><b>{br.nm}</b><small>{l.name}<ChevronDown size={15} /></small></span></button>
      <button type="button" class="isp-n" aria-label="Абоненты, график" onClick={() => { feel('tap'); go('metric', { key: 'all' }) }}><Num v={l.now.all} f={people} class="numeral" /><small>{plural(Math.floor(l.now.all), 'абонент', 'абонента', 'абонентов')}, <em class={l.hour.add >= l.hour.lost ? 'up' : 'dn'}>{plus(l.hour.add - l.hour.lost)} за час</em></small></button></> : <button type="button" class="isp-id" onClick={() => { feel('tap'); root('new') }}><Logo sign={0} col="#33454f" /><span><b>Мой провайдер</b><small>Создайте свою компанию связи</small></span></button>}</div>
    {!s.draw && <div class="isp-side"><IconBtn icon={Layers} label="Слои карты" class="glass" onClick={() => go('layers')} />{!!s.b && <IconBtn icon={LocateFixed} label="Показать мою сеть" class="glass" onClick={() => void M.v?.home()} />}{!!s.b && <IconBtn icon={Pencil} label="Нарисовать район" class="glass" onClick={() => draw(br?.mob ? 'cover' : 'home')} />}</div>}
    {!s.draw && !stack.length && !!s.b && s.layer !== 'none' && <div class="isp-leg"><b>{s.layer === 'rival' ? s.rival : LAYER_NAME[s.layer]}</b>{legend(s.layer).map(([c, n]) => <span key={n}><i style={{ background: c }} />{n}</span>)}{s.layer === 'rival' && <span>оценка</span>}</div>}
    {info && !info.ready && !!info.brands.length && <div class="isp-calc">Считаем сеть после перерыва… {int(info.part * 100)}%</div>}
    {s.draw ? <Draw kind={s.draw} /> : <Dock />}</div>
}
/** The map keeps its middle in the free part of the screen. */
function lay() { const st = ui.v.stack.length, H = window.innerHeight, W = window.innerWidth, sheet = document.querySelector<HTMLElement>('.sheet'), dock = document.querySelector<HTMLElement>('.isp-dock'); M.v?.pad(wide() ? { left: st ? 10 : (dock?.offsetWidth ?? 320) + 8, right: st ? Math.min(420, W * 0.52) : 60, top: 10, bottom: 10 } : { left: 0, right: 0, top: 80, bottom: st ? Math.min(sheet?.offsetHeight ?? 0, H * 0.6) : (dock?.offsetHeight ?? 190) }) }
export function draw(kind: 'cover' | 'home') { ui.set({ stack: [] }); isp.set({ draw: kind }) }
function hit(h: Hit) {
  feel('tap'); sfx('tap'); if (!isp.v.b) { root('new'); return } if (ui.v.stack.length && h.kind === 'place' && !['place', 'layers'].includes((ui.v.stack.at(-1) as { p?: string }).p ?? '')) { ui.set({ stack: [] }); return }
  if (h.kind === 'tower') root('tower', { id: h.id }); else if (h.kind === 'crowd') root('crowd', { id: h.id }); else if (h.kind === 'zone') root('zone', { id: h.id }); else if ('lat' in h) root('place', { lat: h.lat, lon: h.lon })
}
export async function holesNow() { const l = await sim.ispHoles(...at(), M.v?.box()); M.v?.holes(l, n => `${big(n)} чел.`); return l }
/** Finds uncovered people and orders the stations at once. */
export async function closeHoles() {
  const m = M.v, z = m?.zoom() ?? 0, o = isp.v.land?.st && z < 8 ? {} : { box: m?.box() }; toast('Ищем места без сигнала…'); const p = await sim.ispPlan(...at(), { ...o, max: 60 }); if (!p.st.length) { toast('Рядом нет белых пятен: все живут под сигналом', 'ok'); return }
  const n = await run(sim.ispBuild(...at(), p.st), 'build'), b = isp.v.land?.building.length ?? 0; toast(`Новых станций: ${n}. Сигнал получат ${big(p.people)} чел.${b ? ` Мачты строятся: ${b}` : ''}`, 'ok')
}
function Dock() {
  const world = use(live, v => v.slow?.incidents.filter(i => !i.start).length ?? 0)
  const l = use(isp, s => s.land), info = use(isp, s => s.info); useTick(1000); const now = gameNow()
  if (!l) return <div class="isp-dock dock"><Btn icon={MapPinPlus} tone="main" class="big" hint="Город, готовые вышки и тарифы: меньше минуты" onClick={() => root('new')}>Создать провайдера</Btn><nav><Tab icon={Globe} name="Весь мир" on={closeIsp} n={world} /></nav></div>
  const wait = l.faults.filter(f => !f.start), crowd = l.crowds.find(c => !c.cows.length), mob = l.b.mob, first = info?.brands.length && !l.st && !l.zn
  const act = wait.length ? { icon: Wrench, nm: wait.length > 1 ? `Починить всё (${wait.length})` : 'Починить', hint: wait.length > 1 ? `Без связи примерно ${big(wait.reduce((a, f) => a + f.people, 0))} чел.` : wait[0].nm, run: () => { feel('heavy'); void run(sim.ispFix(), 'fix') } }
    : crowd ? { icon: Truck, nm: 'Привезти временную вышку', hint: `${crowd.nm}: ждут ${big(crowd.n)} чел.`, run: () => root('crowd', { id: crowd.i }) }
    : first ? { icon: MapPinPlus, nm: mob ? 'Поставить первую вышку' : 'Подключить первый район', hint: 'Обведите район пальцем, остальное сделает игра', run: () => draw(mob ? 'cover' : 'home') }
    : mob && l.now.hot > 0 ? { icon: Zap, nm: 'Разгрузить', hint: `Переполнено вышек: ${l.now.hot}`, run: () => { void run(sim.ispRelieve(...at()), 'build').then(r => toast(`Усилено станций: ${r.up}, новых: ${r.add}`, 'ok')) } }
    : mob ? { icon: SignalHigh, nm: 'Закрыть белые пятна', hint: 'Вышки встанут там, где люди без сигнала', run: () => { void closeHoles() } } : { icon: Pencil, nm: 'Подключить ещё район', hint: 'Обведите дома пальцем', run: () => draw('home') }
  return <div class="isp-dock dock">{(l.faults.length > 0 || l.crowds.length > 0 || l.building.length > 0) && <div class="chips">
    {l.faults.map(f => <button type="button" key={f.i} class={`chip ${f.start ? 'warn' : 'bad'}`} onClick={() => { feel('tap'); go('faults') }}><b>{f.nm}</b><small>{f.start ? `Чиним, осталось ${duration(Math.max(0, f.end - now))}` : 'Ждёт ремонта'}</small><span>{f.towers > 0 && `вышек ${f.towers}, `}без связи <b>{big(f.people)}</b></span>{!!f.start && <u><i style={{ transform: `scaleX(${Math.min(1, (now - f.start) / (f.end - f.start))})` }} /></u>}</button>)}
    {l.crowds.map(c => <button type="button" key={c.i} class="chip" onClick={() => { feel('tap'); root('crowd', { id: c.i }) }}><b>{c.nm}</b><small>{c.from > now ? `Начало через ${duration(c.from - now)}` : `Идёт, закончится через ${duration(c.to - now)}`}</small><span>людей <b>{big(c.n)}</b></span></button>)}
    {l.building.length > 0 && <button type="button" class="chip" onClick={() => { feel('tap'); go('towers', { cut: 'build' }) }}><b>Строится: {l.building.length}</b><small>{l.building[0].nm}, осталось {duration(Math.max(0, l.building[0].at - now))}</small><u><i style={{ transform: `scaleX(${Math.min(1, (now - l.building[0].from) / Math.max(1, l.building[0].at - l.building[0].from))})` }} /></u></button>}</div>}
    <Btn icon={act.icon} tone="main" class="big" hint={act.hint} onClick={act.run} sound={false}>{act.nm}</Btn>
    <nav><Tab icon={Globe} name="Весь мир" on={closeIsp} n={world} /><Tab icon={ChartSpline} name="Сводка" on={() => go('sum')} /><Tab icon={TagIcon} name="Тарифы" on={() => go('tariffs')} /><Tab icon={UsersRound} name="Клиенты" on={() => go('clients')} n={l.stars < 3 ? 1 : 0} /><Tab icon={LayoutGrid} name="Ещё" on={() => go('more')} n={l.faults.length} /></nav></div>
}
function Tab({ icon: I, name, on, n = 0 }: { icon: typeof Globe; name: string; on: () => void; n?: number }) { return <button type="button" onClick={() => { feel('tap'); sfx('tap'); on() }}><I size={24} strokeWidth={1.9} /><span>{name}</span>{n > 0 && <em>{n}</em>}</button> }
/** The finger draws an outline over the map. */
function Draw({ kind }: { kind: 'cover' | 'home' }) {
  const el = useRef<HTMLDivElement>(null), pts = useRef<[number, number][]>([]), [d, setD] = useState(''), end = () => isp.set({ draw: null }), both = isp.v.land?.b.mob && isp.v.land.b.home
  const add = (e: PointerEvent) => { const r = el.current!.getBoundingClientRect(), p: [number, number] = [e.clientX - r.left, e.clientY - r.top], q = pts.current.at(-1); if (q && Math.hypot(p[0] - q[0], p[1] - q[1]) < 5) return; pts.current.push(p); setD('M' + pts.current.map(x => x.map(v => v.toFixed(0)).join()).join('L') + 'Z') }
  const up = () => { const p = pts.current, m = M.v; if (!m || p.length < 3) { pts.current = []; setD(''); if (p.length) toast('Обведите район пальцем, не отрывая его'); return } let area = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; area += a[0] * b[1] - b[0] * a[1] }); if (Math.abs(area) < 900) { pts.current = []; setD(''); toast('Слишком маленький район, обведите побольше'); return } const step = Math.max(1, Math.floor(p.length / 60)), poly = p.filter((_, i) => i % step === 0).flatMap(x => m.toGeo(x[0], x[1])); isp.set({ draw: null }); root('area', { poly, kind: kind === 'home' ? 'h' : 'm' }) }
  return <div class="draw" ref={el} onPointerDown={e => { if ((e.target as HTMLElement).closest('.draw-b')) return; pts.current = []; try { el.current!.setPointerCapture(e.pointerId) } catch { /* the finger is already gone */ } add(e) }} onPointerMove={e => { if (pts.current.length) add(e) }} onPointerUp={up} onPointerCancel={() => { pts.current = []; setD('') }}><svg><path d={d} /></svg><div class="draw-b"><p><b>{kind === 'home' ? 'Обведите дома, которым нужен интернет' : 'Обведите район, где нужен сигнал'}</b><small>Ведите пальцем по карте. Игра сама всё расставит</small></p>{both && <Btn tone="quiet" onClick={() => isp.set({ draw: kind === 'home' ? 'cover' : 'home' })}>{kind === 'home' ? 'Вышки' : 'Дома'}</Btn>}<IconBtn icon={X} label="Отменить рисование" onClick={end} /></div></div>
}
