import { Bell, BellOff, Check, ChevronRight, CircleCheck, CircleSlash, CircleX, Globe, LineChart, MapPin, Minus, MonitorSmartphone, Network, Plus, Router, Search, Server, ShieldAlert, Smile, Star, TriangleAlert, Turtle, User, Wrench, Zap, BookOpen, Cable, Swords } from 'lucide-preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { feel, live, nav, sfx, sim, toast, worldData } from '../app/client'
import { Store, use } from '../app/store'
import { CATS, type Cat } from '../data/apps'
import { CLOSED, secs, STATUS } from '../sim/apps'
import { big, pct, plural, uptimePct } from '../sim/format'
import { MIN } from '../sim/repair'
import type { Cause, Link } from '../sim/sites'
import type { SiteMetric } from '../worker/host'
import { Chart, Spark } from './chart'
import { Btn, Empty, Head, IconBtn, Row, Section, Seg, useAsk, type IconT } from './kit'

export const ST_ICON: IconT[] = [CircleCheck, Turtle, TriangleAlert, CircleX], ST_TONE = ['ok', 'slow', 'part', 'down']
export const stText = (st: number) => (st === 9 ? 'Здесь не представлен' : STATUS[st])
export const NOT_REAL = 'Это симуляция. Игра не выходит в интернет и не знает настоящего состояния этих сайтов.'
export const openTime = (ms: number) => (ms < 1 ? '0' : secs(ms / 1000))
export const errPct = (v: number) => (v < 0.001 ? 'нет' : pct(v, v < 0.1 ? 1 : 0))
export function StatusText({ st }: { st: number }) { const I = st === 9 ? CircleSlash : ST_ICON[st]; return <span class={`st ${st === 9 ? 'none' : ST_TONE[st]}`}><I size={15} />{stText(st)}</span> }

/** The country of the player, guessed from the time zone, so that the first answer is about their own home. */
function home(): string { const city = Intl.DateTimeFormat().resolvedOptions().timeZone.split('/').pop()!.replace(/_/g, ' '), s = worldData.sites.find(x => x.name === city); return s?.cc ?? 'DE' }
export const place = new Store<{ a: string; b: string; metric: SiteMetric; cat: Cat | '' | 'fav'; order: 'bad' | 'size' | 'name' }>({ a: home(), b: home() === 'US' ? 'DE' : 'US', metric: 'ms', cat: '', order: 'bad' })
const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е')

// ---------------------------------------------------------------- the list
export function Sites({ pick }: { pick?: 'break' }) {
  const l = useAsk(() => sim.sites(), [], 1500), fav = use(live, v => v.slow?.fav) ?? [], cat = use(place, p => p.cat), order = use(place, p => p.order), [q, setQ] = useState('')
  const shown = useMemo(() => { const t = norm(q.trim()), base = (l ?? []).filter(x => (t ? norm(x.name).includes(t) : cat === 'fav' ? fav.includes(x.id) : !cat || x.cat === cat)); return base.sort((a, b) => (order === 'bad' ? b.st - a.st || (b.st ? b.err - a.err : 0) || +(b.bad > 0) - +(a.bad > 0) : 0) || (order === 'name' ? a.name.localeCompare(b.name, 'ru') : b.want - a.want)) }, [l, q, cat, order, fav])
  const n = [0, 0, 0, 0]; for (const x of l ?? []) n[x.st]++
  return <><Head icon={Globe} title={pick ? 'Какой сайт сломать' : 'Сайты'} sub={!l ? 'Считаем состояние…' : n[0] === l.length ? `Все ${l.length} работают отлично` : [n[3] && `не работают: ${n[3]}`, n[2] && `с перебоями: ${n[2]}`, n[1] && `медленно: ${n[1]}`, `отлично: ${n[0]}`].filter(Boolean).join(' · ')} /><div class="body">
    <label class="find"><Search size={20} /><input value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} placeholder="Название сайта или приложения" aria-label="Какой сайт найти" enterkeyhint="search" /></label>
    {!q && <div class="tags line" role="radiogroup" aria-label="Категория">{([['', 'Все'], ['fav', 'Избранное'], ...CATS.map(c => [c.id, c.name])] as [typeof cat, string][]).map(([k, t]) => <button type="button" role="radio" aria-checked={cat === k} class={cat === k ? 'on' : ''} key={k} onClick={() => { feel('tap'); place.set({ cat: k }) }}>{t}</button>)}</div>}
    <Seg label="Порядок" items={[['bad', 'Сначала проблемные'], ['size', 'Популярные'], ['name', 'По алфавиту']]} v={order} on={x => place.set({ order: x })} />
    {!l && <div class="skeleton" />}{l && !shown.length && <Empty icon={cat === 'fav' && !q ? Star : Search}>{cat === 'fav' && !q ? 'Здесь появятся сайты, которые вы отметите звёздочкой.' : 'Такого сайта в игре нет.'}</Empty>}
    <div class="apps">{shown.map(x => <div class="app-row" key={x.id}><button type="button" class="app-go" onClick={() => { feel('tap'); nav.open(pick ? { k: 'breakit', id: x.id } : { k: 'site', id: x.id }) }}><span class="grow"><b>{x.name}</b><StatusText st={x.st} />{!x.st && x.bad > 0 && <small>сбой в {x.bad} {plural(x.bad, 'стране', 'странах', 'странах')}</small>}</span><Spark v={x.spark} h={30} color={x.st > 1 ? '#FF5C52' : x.st ? '#FFB347' : '#57D3C3'} /><span class="app-ms">{x.err > CLOSED ? '—' : openTime(x.ms)}</span></button>{!pick && <IconBtn icon={Star} label={fav.includes(x.id) ? `${x.name}: убрать из избранного` : `${x.name}: в избранное`} on={fav.includes(x.id)} onClick={() => void sim.fav(x.id)} />}</div>)}</div>
    <p class="note">{NOT_REAL} Справа среднее время открытия по миру, на графике последний час.</p>
  </div></>
}

// ---------------------------------------------------------------- repairing what a site depends on
type Cure = { name: string; run: () => void; go: () => void }
/** What the button next to a broken link does. It uses the same actions as the rest of the game. */
export function cureOf(c: Cause): Cure {
  const slow = live.v.slow, inc = c.inc ? slow?.incidents.find(i => i.id === c.inc) : undefined, go = () => { if (c.inc) nav.open({ k: 'inc', id: c.inc }); else if (c.kind === 'break') { const [a] = c.id.slice(2).split(':'); nav.open({ k: 'breakit', id: 'a:' + a }) } else if (c.id === 'cables') nav.open({ k: 'offlist' }); else if (c.kind === 'jam') nav.open({ k: 'busiest' }); else nav.open({ k: 'object', id: c.id }) }
  if (inc) return inc.start ? { name: 'Ремонт идёт', run: go, go } : { name: 'Починить', run: () => { sfx('fix'); feel('heavy'); void sim.fix(inc.id) }, go }
  if (c.kind === 'break') { const k = c.id.slice(2); return slow?.breaks[k]?.up ? { name: 'Ремонт идёт', run: go, go } : { name: 'Починить', run: () => { sfx('fix'); feel('heavy'); void sim.mendSite(k) }, go } }
  if (c.kind === 'off') { const ids = (c.ids ?? [c.id]).filter(id => slow?.offs[id]); return !ids.length ? { name: 'Подробнее', run: go, go } : ids.every(id => slow!.offs[id].up) ? { name: 'Включается', run: go, go } : { name: 'Включить', run: () => { sfx('on'); void sim.switch(ids, true, 'Включается обратно') }, go } }
  if (c.kind === 'load') return { name: 'Усилить', run: () => { sfx('build'); void sim.level(c.id, 'boost'); toast('Добавляем мощности', 'ok') }, go }
  return { name: 'Смотреть', run: go, go }
}
const ROLE: Record<Link['role'], IconT> = { user: User, isp: Router, dns: BookOpen, cdn: Zap, cable: Cable, dc: Server }
function Chain({ l }: { l: Link[] }) {
  use(live, v => v.slow)
  return <ol class="chain">{l.map(x => { const I = ROLE[x.role], cure = x.cause && cureOf(x.cause), open = cure?.go ?? (() => nav.open({ k: 'object', id: x.id })); return <li key={x.role} class={x.role !== 'user' && x.st ? ST_TONE[x.st] : ''}><button type="button" onClick={() => { feel('tap'); open() }}><span class="ci"><I size={20} /></span><span class="grow"><small>{x.title}</small><b>{x.name}</b><em>{x.role !== 'user' && x.st > 0 && <TriangleAlert size={13} />}{x.note}</em></span><ChevronRight size={18} class="chev" /></button>{cure && x.role !== 'user' && <Btn icon={cure.name === 'Починить' ? Wrench : undefined} tone={['Починить', 'Включить', 'Усилить'].includes(cure.name) ? 'main' : 'plain'} sound={false} onClick={cure.run}>{cure.name}</Btn>}</li> })}</ol>
}

// ---------------------------------------------------------------- the map
let idMap: Promise<{ w: number; h: number; d: Uint8Array }> | null = null
const TOP = 84, BOT = -58
const loadMap = () => (idMap ??= new Promise((ok, no) => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'), y0 = Math.round(((90 - TOP) / 180) * img.height), h = Math.round(((TOP - BOT) / 180) * img.height); c.width = img.width; c.height = h; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, -y0); const px = x.getImageData(0, 0, c.width, h).data, d = new Uint8Array(c.width * h); for (let i = 0; i < d.length; i++) d[i] = px[i * 4]; ok({ w: c.width, h, d }) }; img.onerror = no; img.src = 'assets/country-id.png' }))
const RGB = [[35, 104, 98], [255, 179, 71], [255, 122, 69], [226, 58, 50]], NONE = [40, 55, 65]
/** Flat map: one colour per state, a hatch for a partial outage. Two fingers or the buttons zoom, a tap chooses a country. */
export function StateMap({ st, sel, onPick }: { st: Uint8Array; sel: string; onPick: (cc: string) => void }) {
  const cv = useRef<HTMLCanvasElement>(null), pic = useRef<HTMLCanvasElement | null>(null), v = useRef({ k: 1, x: 0.5, y: 0.5 }), cur = useRef({ onPick, draw: () => {} }), [zoom, setZoom] = useState(1); cur.current.onPick = onPick
  const sig = st.join('') + sel, s = worldData.countries.findIndex(c => c.cc === sel)
  const clampV = () => { const o = v.current; o.k = Math.max(1, Math.min(9, o.k)); const h = 0.5 / o.k; o.x = Math.max(h, Math.min(1 - h, o.x)); o.y = Math.max(h, Math.min(1 - h, o.y)) }
  const draw = () => { const c = cv.current, p = pic.current; if (!c || !p) return; const W = c.clientWidth, H = c.clientHeight, D = Math.min(3, devicePixelRatio || 1); if (c.width !== Math.round(W * D)) { c.width = Math.round(W * D); c.height = Math.round(H * D) } clampV(); const o = v.current, x = c.getContext('2d')!; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.fillStyle = '#0a1319'; x.fillRect(0, 0, c.width, c.height); const w = p.width / o.k, h = p.height / o.k; x.drawImage(p, o.x * p.width - w / 2, o.y * p.height - h / 2, w, h, 0, 0, c.width, c.height) }
  cur.current.draw = draw
  useEffect(() => { let on = true; void loadMap().then(m => {
    if (!on) return; const c = pic.current ?? document.createElement('canvas'); c.width = m.w; c.height = m.h; const x = c.getContext('2d')!, im = x.createImageData(m.w, m.h), o = new Uint32Array(im.data.buffer), pack = (r: number, g: number, b: number) => (255 << 24) | (b << 16) | (g << 8) | r, sea = pack(10, 19, 25), lut = RGB.map(q => pack(q[0], q[1], q[2])), none = pack(NONE[0], NONE[1], NONE[2]), dark = pack(150, 52, 30), white = pack(240, 250, 250), edge = pack(12, 26, 32)
    for (let y = 0, i = 0; y < m.h; y++) for (let k = 0; k < m.w; k++, i++) { const id = m.d[i]; if (!id) { o[i] = sea; continue } const z = st[id - 1], border = m.d[i + 1] !== id || m.d[i + m.w] !== id; if (id - 1 === s && (border || m.d[i - 1] !== id || m.d[i - m.w] !== id || m.d[i + 2] !== id || m.d[i + 2 * m.w] !== id)) o[i] = white; else o[i] = border && m.d[i + 1] && m.d[i + m.w] ? edge : z > 3 ? none : z === 2 && (k + y) % 10 < 3 ? dark : lut[z] }
    x.putImageData(im, 0, 0); pic.current = c; draw()
  }); return () => { on = false } }, [sig])
  const step = (f: number) => { const o = v.current, c = worldData.countries[s]; if (f > 1 && o.k === 1 && c) { o.x = (c.lon + 180) / 360; o.y = (TOP - c.lat) / (TOP - BOT) } o.k *= f; clampV(); setZoom(o.k); draw() }
  useEffect(() => {
    const c = cv.current!, pt = new Map<number, [number, number]>(), ro = new ResizeObserver(() => cur.current.draw()); ro.observe(c); let moved = false, last: [number, number] = [0, 0], start: [number, number] = [0, 0], span = 0
    const at = (e: PointerEvent): [number, number] => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }, mid = (): [number, number] => { const l = [...pt.values()]; return [l.reduce((a, p) => a + p[0], 0) / l.length, l.reduce((a, p) => a + p[1], 0) / l.length] }, wide = () => { const [a, b] = [...pt.values()]; return Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1])) }
    const down = (e: PointerEvent) => { pt.set(e.pointerId, at(e)); if (pt.size === 1) { moved = false; start = at(e) } else { moved = true; span = wide() } last = mid() }
    const move = (e: PointerEvent) => { if (!pt.has(e.pointerId)) return; pt.set(e.pointerId, at(e)); const p = at(e); if (Math.hypot(p[0] - start[0], p[1] - start[1]) > 8) moved = true; if (!moved) return; const o = v.current, m = mid(); if (pt.size === 2) { const w = wide(), k0 = o.k; o.k = Math.max(1, Math.min(9, (o.k * w) / span)); span = w; const fx = m[0] / c.clientWidth - 0.5, fy = m[1] / c.clientHeight - 0.5; o.x += fx / k0 - fx / o.k; o.y += fy / k0 - fy / o.k } o.x -= (m[0] - last[0]) / c.clientWidth / o.k; o.y -= (m[1] - last[1]) / c.clientHeight / o.k; last = m; cur.current.draw() }
    const up = (e: PointerEvent) => { if (!pt.delete(e.pointerId)) return; setZoom(v.current.k); if (pt.size) { last = mid(); return } if (moved || e.type !== 'pointerup') return
      const [px, py] = at(e), o = v.current; void loadMap().then(m => { const X = (o.x + (px / c.clientWidth - 0.5) / o.k) * m.w, Y = (o.y + (py / c.clientHeight - 0.5) / o.k) * m.h, R = (14 / o.k) * (m.w / c.clientWidth); let best = 0, bd = Infinity; for (let y = Math.max(0, Math.floor(Y - R)); y < Math.min(m.h, Y + R); y++) for (let x = Math.max(0, Math.floor(X - R)); x < Math.min(m.w, X + R); x++) { const id = m.d[y * m.w + x]; if (!id) continue; const d = Math.hypot(x - X, y - Y); if (d < bd) { bd = d; best = id } } if (best) { feel('tap'); cur.current.onPick(worldData.countries[best - 1].cc) } }) }
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) c.addEventListener(t, up)
    return () => { ro.disconnect(); c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) c.removeEventListener(t, up) }
  }, [])
  return <div class="smap"><canvas ref={cv} class={zoom > 1.01 ? 'free' : ''} role="img" aria-label="Карта мира: где сайт работает, а где нет" /><div class="smap-z"><IconBtn icon={Plus} label="Приблизить карту" onClick={() => step(1.9)} /><IconBtn icon={Minus} label="Отдалить карту" onClick={() => step(1 / 1.9)} /></div><div class="smap-l">{STATUS.map((t, k) => <span key={t}><i class={ST_TONE[k]} />{['хорошо', 'медленно', 'с перебоями', 'недоступен'][k]}</span>)}<span><i />не представлен</span></div></div>
}
/** A list of countries for those who do not want to aim at the map. */
export function CountryPick({ slot, id }: { slot: 'a' | 'b'; id: string }) {
  const [q, set] = useState(''), v = use(place, p => p[slot]), s = useAsk(() => sim.site(id), [id]), t = norm(q.trim()), l = useMemo(() => worldData.countries.map((c, i) => ({ c, i })).filter(x => !t || norm(x.c.name).includes(t)).sort((a, b) => b.c.pop * b.c.share - a.c.pop * a.c.share).slice(0, t ? 60 : 90), [t])
  return <><Head icon={MapPin} title="Страна" sub="Откуда открывать сайт" /><div class="body"><label class="find"><Search size={20} /><input value={q} onInput={e => set((e.target as HTMLInputElement).value)} placeholder="Название страны" aria-label="Какую страну найти" enterkeyhint="search" /></label>{!l.length && <Empty icon={Search}>Такой страны на карте нет.</Empty>}{l.map(({ c, i }) => <Row key={c.cc} icon={c.cc === v ? Check : MapPin} tone={c.cc === v ? 'ok' : 'dim'} title={c.name} sub={s ? <StatusText st={s.map[i]} /> : undefined} go={false} onClick={() => { place.set({ [slot]: c.cc }); nav.back() }} />)}</div></>
}

// ---------------------------------------------------------------- one site
const H = 60 * MIN, SPANS: [number, string][] = [[H, 'Час'], [24 * H, '24 ч'], [7 * 24 * H, '7 дн.'], [30 * 24 * H, '30 дн.']]
const FMT: Record<SiteMetric, (v: number) => string> = { ms: openTime, err: v => pct(v, v < 0.1 ? 1 : 0), users: big, hurt: big, complain: v => big(v) }
export function useSiteSeries(id: string, what: SiteMetric, span: number) { return useAsk(() => sim.siteSeries(id, what, span), [id, what, span], span > 24 * H ? 6000 : 1500) }
function History({ id, what, name, h = 150, usual }: { id: string; what: SiteMetric; name: string; h?: number; usual?: number }) {
  const [span, set] = useState(H), s = useSiteSeries(id, what, span), marks = useAsk(() => sim.marks(id, s?.from ?? 0), [id, span, !s], 5000), lines = useMemo(() => [{ name, color: '#2FA597', p: s?.p ?? [] }], [s, name])
  return <><Seg label="Период" items={SPANS} v={span} on={set} />{s && s.p.length > 1 ? <Chart key={what} label={name} lines={lines} from={Math.max(s.from, Math.min(s.since, s.to - MIN))} to={s.to} f={FMT[what]} min={0} marks={marks ?? []} guide={usual ? { v: usual, name: 'обычно' } : undefined} h={h} live /> : <div class="chart-wait">{!s ? 'Строим график…' : what === 'ms' ? 'Сайт почти ни у кого не открывался или данных ещё мало.' : 'Здесь ещё мало данных. График появится через минуту.'}</div>}</>
}
export function Site({ id }: { id: string }) {
  const cc = use(place, p => p.a), what = use(place, p => p.metric), s = useAsk(() => sim.site(id, cc), [id, cc], 1000), fns = useAsk(() => sim.siteFns(id, cc), [id, cc], 1500), chain = useAsk(() => sim.siteChain(id, cc), [id, cc], 1500), fav = use(live, v => !!v.slow?.fav.includes(id)), bell = use(live, v => !!v.slow?.bells.includes(id.slice(2))); use(live, v => v.slow)
  if (!s || s.id !== id) return <><Head icon={Globe} title="Сайт" /><div class="body"><div class="skeleton" /></div></>
  const top = s.causes[0], cure = top && cureOf(top), here = s.here!, I = ST_ICON[s.st], quiet = !s.st && !(s.slowC + s.partC + s.downC)
  const tiles: [SiteMetric, string, string, boolean][] = [['ms', 'Время открытия', s.err > CLOSED ? 'нет' : openTime(s.ms), s.err > CLOSED || s.ms > s.usual * 1.45], ['err', 'Ошибок', errPct(s.err), s.err > 0.02], ['users', 'Сейчас онлайн', s.users < 1 ? 'никого' : big(s.users), s.users < s.want * 0.9], ['hurt', 'Затронуто людей', s.hurt < 1 ? 'никого' : big(s.hurt), s.hurt > s.want * 0.01]], active = what === 'complain' ? 'ms' : what
  return <><Head icon={Globe} title={s.name} sub={`${s.by}${s.est ? ' (оценка)' : ''}`} tools={<>{fav && <IconBtn icon={bell ? Bell : BellOff} label={bell ? 'Выключить уведомления об этом сайте' : 'Уведомлять об этом сайте'} on={bell} onClick={() => { void sim.bell(id); toast(bell ? `${s.name}: уведомления выключены` : `${s.name}: сообщим о сбое и восстановлении`, 'ok') }} />}<IconBtn icon={Star} label={fav ? 'Убрать из избранного' : 'В избранное'} on={fav} onClick={() => { void sim.fav(id); if (!fav) toast('В избранном. Колокольчик включает уведомления', 'ok') }} /></>} /><div class="body">
    <div class={`site-st ${ST_TONE[s.st]}`}><I size={34} /><div><b>{STATUS[s.st]}</b><p>{s.text}</p></div></div>
    {cure && <div class="cure"><Btn icon={Wrench} tone={['Починить', 'Включить', 'Усилить'].includes(cure.name) ? 'main' : 'plain'} sound={false} onClick={cure.run}>{cure.name}</Btn><Btn onClick={cure.go}>К причине</Btn></div>}
    {s.causes.length > 1 && <Section title="Все причины">{s.causes.map(c => { const q = cureOf(c); return <Row key={c.id + c.kind} title={c.text[0].toUpperCase() + c.text.slice(1)} onClick={q.go} /> })}</Section>}
    <Section title="Сейчас"><div class="tiles" role="radiogroup" aria-label="Показатель на графике">{tiles.map(([k, n, v, bad]) => <button type="button" role="radio" aria-checked={active === k} class={`${active === k ? 'on' : ''} ${bad ? 'bad' : ''}`} key={k} onClick={() => { feel('tap'); place.set({ metric: k }) }}><small>{n}</small><b>{v}</b></button>)}<button type="button" class={s.uptime < 0.99 ? 'bad' : ''} onClick={() => { feel('tap'); nav.open({ k: 'uptime', id }) }}><small>Uptime</small><b>{uptimePct(s.uptime)}</b><LineChart size={16} /></button></div>
      <History id={id} what={active} name={tiles.find(t => t[0] === active)![1]} usual={active === 'ms' ? s.usual : active === 'users' ? s.want : undefined} /></Section>
    <Section title="Где работает" end={quiet ? 'везде хорошо' : [s.downC && `не работает: ${s.downC}`, s.partC && `с перебоями: ${s.partC}`, s.slowC && `медленно: ${s.slowC}`].filter(Boolean).join(' · ')}><StateMap st={s.map} sel={cc} onPick={x => place.set({ a: x })} />
      <div class="here"><button type="button" class="here-c" onClick={() => { feel('tap'); nav.open({ k: 'country', id, slot: 'a' }) }}><MapPin size={18} /><b class="grow">{here.name}</b><StatusText st={here.st} /><ChevronRight size={18} class="chev" /></button>{here.st === 9 ? <p>{here.text}</p> : <><div class="facts three"><div class="fact"><small>Открывается за</small><b>{here.err > CLOSED ? 'не открывается' : openTime(here.ms)}</b><em>обычно {openTime(here.usual)}</em></div><div class="fact"><small>Ошибок</small><b>{errPct(here.err)}</b></div><div class="fact"><small>Онлайн</small><b>{here.users < 1 ? 'никого' : big(here.users)}</b></div></div>{here.st > 0 && <p>{here.text}</p>}</>}</div></Section>
    {here.st !== 9 && <Section title="Функции" end={here.name}><div class="fns">{fns?.map(f => { const J = ST_ICON[f.st]; return <div key={f.id} class={ST_TONE[f.st]}><J size={17} /><span>{f.name}</span><b>{f.txt}</b></div> })}</div></Section>}
    <Section title="От чего зависит" end={here.name}>{chain && <Chain l={chain} />}</Section>
    <Section title="Жалобы пользователей" end={`${big(s.complaints)} в минуту`}><History id={id} what="complain" name="Жалоб в минуту" h={120} /><p class="note">Жалобы вымышленные, их число растёт, когда сайт сбоит.</p></Section>
    <Row icon={Zap} title="Сломать сайт или функцию" sub="Режим «Хаос», всё можно починить" onClick={() => nav.open({ k: 'breakit', id })} />
    <Row icon={ShieldAlert} title="Учебная атака" sub="Ударит по серверу, который отвечает за этот сайт" onClick={() => nav.open({ k: 'train', id })} /><Row icon={Swords} title="Атаковать самому" sub="Своя операция с прогнозом, защитники ответят сами" onClick={() => nav.open({ k: 'lab', p: 'atk', id })} />
    <Row icon={Smile} title="Настроение и доверие" sub="Что люди думают об этом сайте" onClick={() => nav.open({ k: 'mood', id })} />
    <p class="note">{NOT_REAL}{s.est ? ' Точных данных о серверах этого сервиса нет, их места это правдоподобная оценка.' : ''}</p>
  </div><footer class="foot"><Btn icon={MonitorSmartphone} tone="main" class="big" onClick={() => nav.open({ k: 'probe', id })}>Открыть как пользователь</Btn></footer></>
}

// ---------------------------------------------------------------- chaos
export function BreakSite({ id }: { id: string }) {
  const a = id.slice(2), fns = useAsk(() => sim.siteFnList(id), [id]), s = useAsk(() => sim.site(id), [id], 1500), b = use(live, v => v.slow?.breaks) ?? {}, all = b[a]
  const flip = (key: string) => { const x = b[key]; if (!x || x.up) { sfx('off'); feel('alarm'); void sim.breakSite(key) } else { sfx('fix'); feel('heavy'); void sim.mendSite(key) } }
  const text = (key: string) => (!b[key] ? 'Работает' : b[key].up ? 'Чиним, работа возвращается постепенно' : 'Сломано вами')
  return <><Head icon={Zap} title={s?.name ?? 'Сайт'} sub="Что сломать. Это всего лишь игра" /><div class="body">
    {s && <div class={`site-st small ${ST_TONE[s.st]}`}>{(() => { const I = ST_ICON[s.st]; return <I size={26} /> })()}<div><b>{STATUS[s.st]}</b><p>{s.text}</p></div></div>}
    <div class="brk"><div class="grow"><b>Весь сайт</b><small>{text(a)}</small></div><Btn icon={all && !all.up ? Wrench : Zap} tone={all && !all.up ? 'main' : 'bad'} sound={false} onClick={() => flip(a)}>{all && !all.up ? 'Починить' : 'Сломать'}</Btn></div>
    <Section title="Отдельные функции">{fns?.map(f => { const k = `${a}:${f.id}`, on = b[k] && !b[k].up; return <div class="brk" key={k}><div class="grow"><b>{f.name}</b><small>{text(k)}</small></div><Btn icon={on ? Wrench : Zap} tone={on ? 'main' : 'plain'} sound={false} onClick={() => flip(k)}>{on ? 'Починить' : 'Сломать'}</Btn></div> })}</Section>
  </div><footer class="foot two"><Btn icon={MonitorSmartphone} onClick={() => nav.open({ k: 'probe', id })}>Как это видят люди</Btn><Btn icon={Network} onClick={() => nav.open({ k: 'site', id })}>Экран сайта</Btn></footer></>
}

/** "Замедлятся: YouTube, Gmail. Перестанет работать: Spotify в 6 странах". */
export function forecastText(l: { name: string; world: number; worst: number; n: number; where: string }[]): string {
  const st = (x: (typeof l)[number]) => x.world || x.worst, w = (x: (typeof l)[number]) => x.name + (x.world ? '' : ` ${x.where || `в ${x.n} ${plural(x.n, 'стране', 'странах', 'странах')}`}`), part = (k: number, one: string, many: string) => { const g = l.filter(x => st(x) === k); if (!g.length) return ''; const same = g.length > 8 && g.every(x => !x.world); return `${g.length === 1 ? one : many}: ${same ? `почти все сайты ${g[0].where || `в ${g[0].n} ${plural(g[0].n, 'стране', 'странах', 'странах')}`}` : g.slice(0, 4).map(w).join(', ') + (g.length > 4 ? ` и ещё ${g.length - 4}` : '')}.` }
  return [part(3, 'Перестанет работать', 'Перестанут работать'), part(2, 'Будет работать с перебоями', 'Будут работать с перебоями'), part(1, 'Замедлится', 'Замедлятся')].filter(Boolean).join(' ')
}
