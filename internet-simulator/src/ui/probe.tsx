import { Check, CheckCheck, ChevronRight, CircleX, Clock3, FileText, Folder, ImageOff, LoaderCircle, Lock, MapPin, MonitorSmartphone, Music, RotateCw, Search, WifiOff } from 'lucide-preact'
import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { feel, live, nav, sim } from '../app/client'
import { use } from '../app/store'
import type { FnValue } from '../sim/apps'
import { hash01 } from '../sim/rng'
import type { Api } from '../worker/host'
import { Btn, countryName, Head, IconBtn, Seg, useAsk } from './kit'
import { openTime, place, ST_TONE, StatusText } from './sites'

/**
 * A drawn model of how a site feels for an ordinary person. Every duration, stall and error comes from `sim.probe`,
 * nothing is decided here: whether try number n fails depends only on the share of errors and on n.
 */
export type Probe = Awaited<ReturnType<Api['probe']>>
const fails = (p: Probe, id: string, err: number, n: number) => err > 0.6 || (fnOf(p, id)?.u === 'call' && fnOf(p, id)!.st > 1) || (err > 0.1 && hash01(`${p.id}${p.cc}${id}${n}`) < err)
const fnOf = (p: Probe, id: string): FnValue | undefined => p.fns.find(f => f.id === id)
/** Seconds an action takes. A file of 40 Mbit stands behind every upload and download. */
const wait = (f: FnValue) => Math.max(0.15, Math.min(20, f.u === 'speed' ? 40 / Math.max(0.4, f.v) : f.u === 'ping' ? f.v / 1000 : f.u === 'call' ? 1.2 : f.v))
type Phase = 'run' | 'ok' | 'bad'
/** Repeats an action again and again with the present values of the simulation. */
function useAction(p: Probe, id: string, rest = 7): { phase: Phase; n: number; sec: number } {
  const [s, set] = useState<{ phase: Phase; n: number; sec: number }>({ phase: 'run', n: 0, sec: 1 }), cur = useRef(p); cur.current = p
  useEffect(() => { let t = 0; const go = (n: number) => { const f = fnOf(cur.current, id); if (!f) return; const bad = fails(cur.current, id, f.err, n), sec = bad ? Math.min(6, 2 + wait(f)) : wait(f); set({ phase: 'run', n, sec }); t = window.setTimeout(() => { set({ phase: bad ? 'bad' : 'ok', n, sec }); t = window.setTimeout(() => go(n + 1), (bad ? rest * 0.7 : rest) * 1000) }, sec * 1000) }; go(0); return () => clearTimeout(t) }, [id])
  return s
}
/** Playing with pauses: `share` of the time is spent waiting for data. */
function usePlayer(p: Probe, start: string) {
  const [s, set] = useState({ on: false, bad: false, stall: false, t: 0 }), cur = useRef(p); cur.current = p
  useEffect(() => {
    let began = performance.now(), t = 0, cycle = 0, n = 0, on = false
    const id = setInterval(() => {
      const q = cur.current, w = fnOf(q, start), b = fnOf(q, 'buffer')?.v ?? 0, now = performance.now(); if (!w) return
      if (!on) { if (now - began > wait(w) * 1000) { if (fails(q, start, w.err, n)) { set({ on: false, bad: true, stall: false, t: 0 }); if (now - began > wait(w) * 1000 + 4000) { n++; began = now; set({ on: false, bad: false, stall: false, t: 0 }) } } else { on = true; set({ on: true, bad: false, stall: false, t: 0 }) } } return }
      if (w.err > 0.9) { on = false; began = now; set({ on: false, bad: false, stall: false, t: 0 }); return }
      cycle = (cycle + 0.2) % 9; const stall = b > 0.012 && cycle > 9 * (1 - Math.min(0.9, b)); if (!stall) t += 0.2; set({ on: true, bad: false, stall, t })
    }, 200); return () => clearInterval(id)
  }, [start]); return s
}
const Spin = ({ size = 28 }: { size?: number }) => <LoaderCircle size={size} class="spin" />
const Bones = ({ n = 3 }: { n?: number }) => <div class="bones">{Array.from({ length: n }, (_, i) => <i key={i} style={{ width: `${92 - ((i * 23) % 40)}%` }} />)}</div>
/** One action with its progress and its result. */
function Op({ p, id, name, bad }: { p: Probe; id: string; name?: string; bad?: string }) {
  const f = fnOf(p, id), s = useAction(p, id); if (!f) return null
  return <div class={`op ${s.phase}`}><span class="op-i">{s.phase === 'run' ? <Spin size={16} /> : s.phase === 'ok' ? <Check size={16} /> : <CircleX size={16} />}</span><span class="grow"><b>{name ?? f.name}</b><small>{s.phase === 'run' ? 'идёт…' : s.phase === 'ok' ? f.txt : bad ?? (f.u === 'call' ? f.txt : 'не получилось, пробуем снова')}</small>{s.phase === 'run' && <u><i key={s.n} style={{ animationDuration: `${s.sec}s` }} /></u>}</span></div>
}
const SKY = [['#1f4d63', '#e9a15b', '#17313d'], ['#27435f', '#d7657c', '#1d2b45'], ['#1c5a5c', '#e8d08a', '#14373a'], ['#3b3a66', '#8fc1d9', '#22223f']]
/** A picture that comes down line by line, as fast as the network allows. */
function Pic({ p, id, k, h = 90 }: { p: Probe; id: string; k: number; h?: number }) {
  const f = fnOf(p, id), [a, b, c] = SKY[k % 4], sec = f ? wait(f) * (1 + (k % 3) * 0.25) : 1, bad = f ? fails(p, id, f.err, k) : false, once = useRef({ sec, bad }), o = once.current
  return <div class="pic" style={{ height: h + 'px' }}>{o.bad ? <span class="pic-x"><ImageOff size={20} /></span> : <svg viewBox="0 0 120 80" preserveAspectRatio="xMidYMid slice" style={{ animationDuration: `${o.sec}s` }} aria-hidden="true"><rect width="120" height="80" fill={a} /><circle cx={28 + ((k * 31) % 66)} cy="30" r="11" fill={b} /><path d={`M0 58 Q ${20 + k * 3} 38 48 54 T 120 46 V80 H0Z`} fill={c} /><path d="M0 68 Q 40 56 70 66 T 120 62 V80 H0Z" fill="#0b1a20" /></svg>}</div>
}

// ---------------------------------------------------------------- video and music
const RES: Record<number, number> = { 0: 24, 144: 26, 240: 40, 360: 64, 480: 96, 720: 170, 1080: 300, 1440: 400, 2160: 480 }
function Video({ p }: { p: Probe }) {
  const s = usePlayer(p, 'watch'), q = fnOf(p, 'quality'), cv = useRef<HTMLCanvasElement>(null), st = useRef({ run: false, w: 300 }); st.current = { run: s.on && !s.stall, w: RES[q?.v ?? 1080] ?? 300 }
  useEffect(() => {
    let raf = 0, t = 0, prev = performance.now()
    const go = (now: number) => { raf = requestAnimationFrame(go); const dt = Math.min(0.1, (now - prev) / 1000); if (dt < 0.03) return; prev = now; const c = cv.current; if (!c) return; const { run, w } = st.current; if (run) t += dt; else if (c.width === w) return
      const h = Math.round((w * 9) / 16); if (c.width !== w) { c.width = w; c.height = h } const x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1f3f5c'); g.addColorStop(0.7, '#d98a5a'); g.addColorStop(1, '#f2c27a'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#ffe9b8'; x.beginPath(); x.arc(w * 0.68, h * (0.5 + 0.05 * Math.sin(t / 5)), h * 0.12, 0, 7); x.fill()
      for (let k = 0; k < 3; k++) { x.fillStyle = ['#7a4a55', '#43344a', '#1a1f2c'][k]; x.beginPath(); x.moveTo(0, h); for (let i = 0; i <= 24; i++) { const u = i / 24, a = u * (5 + k * 3) + t * (0.25 + k * 0.35); x.lineTo(u * w, h * (0.66 + k * 0.11 - 0.07 * Math.sin(a) - 0.035 * Math.sin(a * 2.3 + k))) } x.lineTo(w, h); x.fill() }
      x.strokeStyle = '#1a1f2c'; x.lineWidth = Math.max(1, w / 170); for (let k = 0; k < 4; k++) { const u = ((t * 0.05 + k * 0.23) % 1.2) - 0.1, y = h * (0.2 + 0.05 * k), f = Math.sin(t * 9 + k) * h * 0.018, z = w * 0.018; x.beginPath(); x.moveTo(u * w - z, y - f); x.lineTo(u * w, y); x.lineTo(u * w + z, y - f); x.stroke() } }
    raf = requestAnimationFrame(go); return () => cancelAnimationFrame(raf)
  }, [])
  const mm = `${Math.floor(s.t / 60)}:${String(Math.floor(s.t % 60)).padStart(2, '0')}`
  return <div class="vid"><canvas ref={cv} />{!s.on && <div class="vid-o">{s.bad ? <><CircleX size={30} /><span>Видео не загрузилось</span></> : <Spin size={34} />}</div>}{s.stall && <div class="vid-o soft"><Spin size={34} /></div>}{s.on && <div class="vid-b"><span>{mm}</span><i><u style={{ transform: `scaleX(${Math.min(1, s.t / 240)})` }} /></i><b>{q?.txt}</b></div>}</div>
}
function Player({ p }: { p: Probe }) {
  const s = usePlayer(p, 'play')
  return <div class="tune"><div class="tune-c"><Music size={34} /></div><div class="grow"><b>Ночной поезд</b><small>{s.bad ? 'Песня не загрузилась' : !s.on ? 'Загружаем песню…' : s.stall ? 'Пауза: ждём данные' : 'Играет'}</small><div class={`eq ${s.on && !s.stall ? 'on' : ''}`}>{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ animationDelay: `${-((i * 37) % 100) / 100}s` }} />)}</div></div>{(!s.on && !s.bad) || s.stall ? <Spin size={22} /> : null}</div>
}
// ---------------------------------------------------------------- messages and mail
const TALK = ['Привет! Ты где?', 'Уже еду, буду через 10 минут', 'Захвати, пожалуйста, хлеб', 'Хорошо, что-нибудь ещё?', 'Нет, спасибо!', 'Фото с моря видел?', 'Да, очень красиво']
function Talk({ p, id = 'msg' }: { p: Probe; id?: string }) {
  const [l, set] = useState<{ k: number; st: 0 | 1 | 2 }[]>([]), cur = useRef(p); cur.current = p
  useEffect(() => { const ts: number[] = []; let k = 0; const mark = (n: number, st: 1 | 2) => set(x => x.map(m => (m.k === n ? { ...m, st } : m))); const go = () => { const n = k++, f = fnOf(cur.current, id); set(x => [...x, { k: n, st: 0 as const }].slice(-4)); if (f) { const sec = Math.min(20, f.v); ts.push(window.setTimeout(() => mark(n, 1), Math.min(1500, 200 + sec * 300))); if (!fails(cur.current, id, f.err, n)) ts.push(window.setTimeout(() => mark(n, 2), 300 + sec * 1000)) } ts.push(window.setTimeout(go, 4200)) }; go(); return () => ts.forEach(clearTimeout) }, [])
  const stuck = l.filter(m => m.st < 2 && m.k < (l.at(-1)?.k ?? 0)).length
  return <div class="talk"><div class="msg in">{TALK[5]}</div>{l.map(m => <div class="msg out" key={m.k}>{TALK[m.k % 5]}<span class={m.st === 2 ? 'seen' : ''}>{m.st === 0 ? <Clock3 size={13} /> : m.st === 1 ? <Check size={14} /> : <CheckCheck size={14} />}</span></div>)}{stuck > 1 && <small class="hint">Сообщения не доходят: одна галочка</small>}</div>
}
function Mailbox({ p }: { p: Probe }) {
  const s = useAction(p, 'send', 6), r = useAction(p, 'receive', 8), late = fnOf(p, 'delay')
  return <div class="mail"><h5>Входящие</h5>{r.phase === 'ok' && <div class="letter new" key={r.n}><b>Магазин у дома</b><small>Ваш заказ собран. Письмо шло {late?.txt}</small></div>}{r.phase !== 'ok' && <div class="letter"><small>{r.phase === 'run' ? <><Spin size={13} /> Проверяем почту…</> : <><CircleX size={13} /> Новые письма не приходят</>}</small></div>}<div class="letter"><b>Анна</b><small>Встреча в пятницу</small></div>
    <h5>Исходящие</h5><div class={`letter ${s.phase === 'bad' ? 'stuck' : ''}`}><b>Кому: Анна</b><small>{s.phase === 'run' ? <><Spin size={13} /> Отправляем…</> : s.phase === 'ok' ? <><Check size={13} /> Отправлено</> : <><Clock3 size={13} /> Висит в «Исходящих»</>}</small></div></div>
}
// ---------------------------------------------------------------- pages
function Feed({ p }: { p: Probe }) { return <div class="feed">{['Лена', 'Артём'].map((n, k) => <article key={n}><b><i class={`ava a${k}`} />{n}</b><Pic p={p} id="photos" k={k + (hash01(p.id) * 9 | 0)} h={86} /><small>{k ? 'Наконец-то выходной' : 'Закат сегодня невероятный'}</small></article>)}</div> }
function Results({ p }: { p: Probe }) { const s = useAction(p, 'query', 8); return <div class="res"><div class="bar"><Search size={15} />погода на завтра</div>{s.phase === 'run' ? <Bones n={5} /> : s.phase === 'bad' ? <Broken text="Результаты не загрузились" /> : <>{['Прогноз погоды на завтра', 'Погода по часам', 'Карта осадков'].map(t => <div class="hit" key={t}><b>{t}</b><small>Небольшая облачность, ветер слабый</small></div>)}</>}</div> }
const ANSWER = 'Солнечный свет состоит из разных цветов. Воздух сильнее всего рассеивает синий, поэтому он приходит к нам со всех сторон, и небо кажется голубым.'.split(' ')
function Answer({ p }: { p: Probe }) {
  const s = useAction(p, 'answer', 14), [n, set] = useState(0), f = fnOf(p, 'answer'), step = Math.max(40, Math.min(900, (f?.v ?? 2) * 45))
  useEffect(() => { set(0); if (s.phase !== 'ok') return; const t = setInterval(() => set(x => x + 1), step); return () => clearInterval(t) }, [s.phase, s.n])
  return <div class="talk"><div class="msg out">Почему небо голубое?</div>{s.phase === 'run' ? <div class="msg in"><Spin size={14} /> Думаем над ответом…</div> : s.phase === 'bad' ? <div class="msg in bad"><CircleX size={14} /> Не удалось получить ответ</div> : <div class="msg in">{ANSWER.slice(0, n).join(' ')}{n < ANSWER.length && <i class="caret" />}</div>}</div>
}
function Tiles({ p }: { p: Probe }) { const f = fnOf(p, 'map'), r = useAction(p, 'route', 10), sec = f ? wait(f) : 1, o = useRef({ sec, bad: Array.from({ length: 12 }, (_, i) => (f ? fails(p, 'map', f.err, i) : false)) }).current; return <div class="tmap">{o.bad.map((b, i) => <i key={i} class={b ? 'x' : ''} style={{ animationDelay: `${o.sec * (0.3 + ((i * 7) % 12) / 8)}s` }} />)}<svg viewBox="0 0 120 90" preserveAspectRatio="none" aria-hidden="true">{r.phase === 'ok' && <path key={r.n} d="M14 78 L34 60 L34 40 L70 34 L84 18 L106 14" />}</svg><span>{r.phase === 'run' ? 'Строим маршрут…' : r.phase === 'ok' ? '12 минут, 4,6 км' : 'Маршрут не построен'}</span></div> }
function Game({ p }: { p: Probe }) {
  const f = fnOf(p, 'ping'), ms = f?.v ?? 40, [a, set] = useState(0), dead = (f?.err ?? 0) > 0.9
  useEffect(() => { if (dead) return; const t0 = performance.now(), t = setInterval(() => set((performance.now() - t0) / 1000), Math.max(60, ms * 1.4)); return () => clearInterval(t) }, [Math.round(ms / 20), dead])
  return <div class="arena"><i class="me" /><i class="foe" style={{ left: `${50 + 36 * Math.sin(a * 1.3)}%`, top: `${48 + 26 * Math.cos(a * 1.9)}%`, transitionDuration: `${Math.min(120, ms * 0.6)}ms` }} /><b class={dead ? 'bad' : ms > 150 ? 'bad' : ms > 90 ? 'warn' : ''}>{dead ? 'Нет связи с сервером' : `Пинг ${f?.txt}`}</b>{!dead && ms > 150 && <small>Противник двигается рывками</small>}</div>
}
const GOODS: Record<string, string[]> = { shop: ['Лампа', 'Кружка', 'Рюкзак', 'Часы'], travel: ['Отель у моря', 'Дом в лесу', 'Поездка в центр', 'Комната с видом'] }
function Goods({ p, kind }: { p: Probe; kind: string }) { return <div class="goods">{GOODS[kind].map((n, k) => <div key={n}><Pic p={p} id={kind === 'shop' ? 'images' : 'photos'} k={k + 1} h={54} /><b>{n}</b><small>{[19, 8, 45, 120][k]} €</small></div>)}</div> }
function Bank({ p }: { p: Probe }) { const s = useAction(p, 'pay', 7), b = useAction(p, 'balance', 15); return <div class="bank"><small>Баланс</small><b>{b.phase === 'ok' ? '248,50 €' : b.phase === 'run' ? '…' : 'недоступен'}</b><div class={`letter ${s.phase === 'bad' ? 'stuck' : ''}`}><b>Перевод Анне, 25 €</b><small>{s.phase === 'run' ? <><Spin size={13} /> Проводим платёж…</> : s.phase === 'ok' ? <><Check size={13} /> Выполнен</> : <><CircleX size={13} /> Платёж не прошёл, деньги на месте</>}</small></div></div> }
function Read({ p, wiki }: { p: Probe; wiki: boolean }) { return <div class="read"><b>{wiki ? 'Маяк' : 'Город открыл новую набережную'}</b><Pic p={p} id={wiki ? 'images' : 'video'} k={2} h={80} /><p>{wiki ? 'Маяк это башня с ярким огнём на берегу. Он показывает кораблям безопасный путь ночью и в туман.' : 'Прогулочная зона протянулась на два километра. Здесь появились деревья, скамейки и велодорожка.'}</p></div> }
function Files({ p, kind }: { p: Probe; kind: string }) { const id = kind === 'dev' ? 'read' : 'open', s = useAction(p, id, 12), l = kind === 'dev' ? ['src', 'docs', 'README', 'package'] : kind === 'tool' ? ['План на неделю', 'Идеи', 'Список дел'] : ['Отпуск 2026', 'Документы', 'Фото', 'Смета']; return <div class="files">{s.phase === 'run' ? <Bones n={4} /> : s.phase === 'bad' ? <Broken text="Файлы не открываются" /> : l.map((n, i) => <div key={n}>{i < 2 ? <Folder size={16} /> : <FileText size={16} />}{n}</div>)}</div> }
function Meet({ p }: { p: Probe }) { const f = fnOf(p, 'call'), v = f?.v ?? 1, dead = (f?.err ?? 0) > 0.6 || v < 0.12; return <div class="meet">{[0, 1, 2, 3].map(k => <div key={k} class={dead ? 'off' : v < 0.5 && k % 2 ? 'freeze' : v < 0.8 && k === 1 ? 'freeze' : ''}><i class={`ava a${k}`} style={{ animationDelay: `${-k * 0.7}s` }} /></div>)}<b class={dead ? 'bad' : v < 0.8 ? 'warn' : ''}>{dead ? 'Соединение потеряно' : f?.txt[0].toUpperCase() + (f?.txt.slice(1) ?? '')}</b></div> }
const Broken = ({ text }: { text: string }) => <div class="broken"><CircleX size={24} /><span>{text}</span></div>

const SEEN: Record<string, string[]> = { video: ['watch', 'quality', 'buffer'], stream: ['watch', 'quality', 'buffer'], short: ['watch', 'quality', 'buffer'], music: ['play', 'buffer'], mail: ['send', 'receive', 'delay'], chat: ['msg'], social: ['photos'], search: ['query'], ai: ['answer', 'speed'], maps: ['map', 'route'], game: ['ping'], shop: ['images', 'open'], travel: ['photos'], pay: ['pay', 'balance'], wiki: ['images', 'read'], news: ['video', 'read'], drive: ['open'], tool: ['open'], dev: ['read'], meet: ['call'] }
function Page({ p }: { p: Probe }): ComponentChildren {
  const k = p.kind, hero = k === 'video' || k === 'stream' || k === 'short' ? <Video p={p} /> : k === 'music' ? <Player p={p} /> : k === 'mail' ? <Mailbox p={p} /> : k === 'chat' ? <Talk p={p} /> : k === 'social' ? <Feed p={p} /> : k === 'search' ? <Results p={p} /> : k === 'ai' ? <Answer p={p} /> : k === 'maps' ? <Tiles p={p} /> : k === 'game' ? <Game p={p} /> : k === 'shop' || k === 'travel' ? <Goods p={p} kind={k} /> : k === 'pay' ? <Bank p={p} /> : k === 'wiki' || k === 'news' ? <Read p={p} wiki={k === 'wiki'} /> : k === 'meet' ? <Meet p={p} /> : <Files p={p} kind={k} />
  return <>{hero}<div class="ops">{p.fns.filter(f => !SEEN[k].includes(f.id)).map(f => <Op key={f.id} p={p} id={f.id} />)}</div></>
}
/** Apps that keep old letters and messages on the phone open even without a connection. */
const OFFLINE = new Set(['mail', 'chat'])
export function Phone({ p, tag }: { p: Probe; tag: string }) {
  const [s, set] = useState<{ n: number; phase: Phase; step: number; ms: number }>({ n: 0, phase: 'run', step: 0, ms: p.ms }), cur = useRef(p); cur.current = p; const closed = p.st === 9
  const down = p.st === 3 || closed, was = useRef(down)
  useEffect(() => { let ts: number[] = []; const q = cur.current, bad = q.st === 9 || q.st === 3 || (q.st === 2 && fails(q, 'open', q.err, s.n)), ms = bad ? Math.min(7000, q.ms + 1800) : Math.min(20000, q.ms); set(x => ({ ...x, phase: 'run', step: 0, ms })); ts.push(window.setTimeout(() => set(x => ({ ...x, step: 1 })), ms * 0.18), window.setTimeout(() => set(x => ({ ...x, step: 2 })), ms * 0.45), window.setTimeout(() => { set(x => ({ ...x, phase: bad ? 'bad' : 'ok' })); if (bad && q.st !== 9) ts.push(window.setTimeout(() => set(x => ({ ...x, n: x.n + 1 })), 5000)) }, ms)); return () => { ts.forEach(clearTimeout); ts = [] } }, [s.n])
  // the site breaks or comes back while the person is looking at it
  useEffect(() => { if (was.current !== down) { was.current = down; if (s.phase === 'ok' && down) set(x => ({ ...x, n: x.n + 1 })) } }, [down])
  const cached = OFFLINE.has(p.kind) && !closed, open = s.phase === 'ok' || (s.phase === 'bad' && cached)
  return <div class="phone-w"><div class="phone-t"><b>{tag}</b><StatusText st={p.st} /></div><div class="phone" data-phase={s.phase} data-st={p.st}><div class="ph-bar"><Lock size={12} /><span>{p.name}</span></div>{s.phase === 'run' && <div class="ph-load"><i key={s.n} style={{ animationDuration: `${s.ms}ms` }} /></div>}
    {s.phase === 'bad' && cached && <div class="ph-off"><WifiOff size={14} />Нет соединения</div>}
    <div class="ph-page">{s.phase === 'run' && !(cached && s.n > 0) ? <><div class="ph-step"><Spin size={16} />{s.step === 0 ? 'Ищем адрес сайта…' : s.step === 1 ? 'Соединяемся с сервером…' : 'Загружаем страницу…'}</div><Bones n={7} /></> : open || (cached && s.n > 0) ? <Page p={p} /> : <div class="ph-err"><WifiOff size={34} /><b>{closed ? 'Сервис здесь недоступен' : p.dns ? 'Адрес сайта не найден' : p.st === 2 ? 'Страница не загрузилась' : 'Нет соединения'}</b><small>{closed ? 'В этой стране он не работает и без сбоев.' : p.dns ? 'Серверы могут работать, но телефон не знает, куда идти.' : 'Пробуем ещё раз…'}</small></div>}</div>
    </div><small class="phone-f">{s.phase === 'run' ? 'Открывается…' : s.phase === 'ok' ? `Открылось за ${openTime(s.ms)}` : closed ? 'Не представлен' : 'Не открылось'}</small></div>
}

type Mode = 'now' | 'two' | 'then'
export function ProbeScreen({ id }: { id: string }) {
  const a = use(place, p => p.a), b = use(place, p => p.b), [mode, setMode] = useState<Mode>('now'), [run, again] = useState(0), l = useAsk(() => Promise.all([sim.probe(id, a), mode === 'two' ? sim.probe(id, b) : mode === 'then' ? sim.probe(id, a, true) : Promise.resolve(null)]), [id, a, b, mode], 1200)
  const p = l?.[0], q = l?.[1], ready = p && p.id === id && p.cc === a && (mode === 'now' ? !q : q && (mode === 'two' ? q.cc === b : q.cc === a)), pick = (slot: 'a' | 'b') => <button type="button" class="here-c" onClick={() => { feel('tap'); nav.open({ k: 'country', id, slot }) }}><MapPin size={18} /><b class="grow">{countryName(slot === 'a' ? a : b)}</b><ChevronRight size={18} class="chev" /></button>
  const key = useMemo(() => `${id}${a}${b}${mode}${run}`, [id, a, b, mode, run]); use(live, v => v.slow?.name)
  return <><Head icon={MonitorSmartphone} title={p?.name ?? 'Открыть как пользователь'} sub="Как сайт открывается у обычного человека" tools={<IconBtn icon={RotateCw} label="Открыть заново" onClick={() => again(x => x + 1)} />} /><div class="body">
    <Seg label="Что показать" items={[['now', 'Сейчас'], ['two', 'Две страны'], ['then', 'До и сейчас']] as [Mode, string][]} v={mode} on={setMode} />
    <div class={`cc-row ${mode === 'two' ? 'two' : ''}`}>{pick('a')}{mode === 'two' && pick('b')}</div>
    {ready ? <><div class={`phones ${mode === 'now' ? '' : 'two'}`} key={key}>{mode === 'then' && q && <Phone p={q} tag="Обычный день" />}<Phone p={p} tag={mode === 'then' ? 'Сейчас' : p.country} />{mode === 'two' && q && <Phone p={q} tag={q.country} />}</div>
      {(mode === 'two' ? [p, q!] : [p]).map(x => <p class={`lead tone ${x.st === 9 ? '' : ST_TONE[x.st]}`} key={x.cc}>{x.text}</p>)}</> : <div class="skeleton tall" />}
    <p class="note">Это нарисованный макет внутри игры, а не настоящий сайт. Скорость и ошибки берутся из симуляции.</p>
  </div><footer class="foot up-only"><Btn icon={RotateCw} tone="main" class="big" onClick={() => again(x => x + 1)}>Открыть заново</Btn></footer></>
}
