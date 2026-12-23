import { Check, MapPin, Move, Pencil, Plug, Plus, Satellite, Star } from 'lucide-preact'
import { useState } from 'preact/hooks'
import { feel, live, nav, sfx, sim, ui, type Placing } from '../app/client'
import { G } from '../app/globe-ref'
import { use } from '../app/store'
import { big, pct, plural, uptimePct } from '../sim/format'
import { MINE_MAX, PRESET_IDS, PRESETS, SIZES, spot } from '../sim/mine'
import type { Mine, Preset } from '../sim/types'
import { startPlacing } from './hud'
import { Btn, Empty, Fact, Head, IconBtn, loadTone, objRow, Row, Section, Seg, useAsk } from './kit'

const ms = (v: number) => (v >= 950 ? `${(v / 1000).toFixed(1).replace('.', ',')}\u00a0с` : `${Math.round(v)}\u00a0мс`)
type Own = Awaited<ReturnType<typeof sim.mine>>[number]
const state = (x: Own) => (x.inc ? (x.atk ? <span class="bad">атака</span> : <span class="bad">авария</span>) : x.off ? <span class="warn">включается</span> : !x.on ? 'выключен' : <span class={loadTone(x.load)}>{pct(x.load)}</span>)
/** All objects of the player with what they do right now. */
export function MyServers() {
  const l = useAsk(() => sim.mine(), [], 1500); if (!l) return <><Head icon={Star} title="Мои серверы" /><div class="body"><div class="skeleton" /></div></>
  const on = l.filter(x => x.on && !x.inc), users = l.reduce((a, x) => a + x.users, 0), up = l.length ? l.reduce((a, x) => a + x.uptime, 0) / l.length : 1
  return <><Head icon={Star} title="Мои серверы" sub={l.length ? `${l.length} ${plural(l.length, 'объект', 'объекта', 'объектов')}, работают ${on.length}` : 'Ставятся за секунду и сразу работают'} /><div class="body">
    {l.length > 0 && <div class="facts three"><Fact name="Людей сейчас" v={big(users)} /><Fact name="Нагрузка" v={pct(on.length ? on.reduce((a, x) => a + x.load, 0) / on.length : 0)} note="в среднем" /><Fact name="Uptime" v={uptimePct(up)} note="в среднем" /></div>}
    {!l.length && <Empty icon={Star}>Своих серверов пока нет. Поставьте первый: он сразу примет трафик и ускорит сайты рядом.</Empty>}
    {l.slice().sort((a, b) => +!!b.inc - +!!a.inc || b.load - a.load).map(x => objRow(x.id, state(x), <>{SIZES[x.size].name} · {PRESETS[x.preset].name} · {x.place}<br />uptime {uptimePct(x.uptime)}, людей {big(x.users)}</>, () => { const n = live.v.w.node(x.id); if (n) G.v?.flyTo(n.lat, n.lon, 1.5); nav.open({ k: 'object', id: x.id }) }))}
  </div><footer class="foot"><Btn icon={Plus} tone="main" class="big" onClick={() => startPlacing()}>Поставить{l.length ? ' ещё' : ' первый сервер'}</Btn></footer></>
}
/** The part of an object's card that only own objects have. */
export function MineBlock({ id }: { id: string }) {
  const n = use(live, v => v.w.node(id)), l = useAsk(() => sim.mine(), [id], 1500), near = useAsk(() => sim.nearby(id), [id, n?.mine?.preset, n?.mine?.size], 2000), [edit, setEdit] = useState(false), [name, setName] = useState(n?.name ?? ''), me = l?.find(x => x.id === id); if (!n?.mine) return null
  const m = n.mine, move = () => { ui.set({ placing: { kind: 'mine', move: id, preset: m.preset, rack: m.size, name: n.name, a: null, b: null, size: 0 }, stack: [] }); G.v?.setPreview(null) }, rename = () => { if (name.trim() && name.trim() !== n.name) void sim.alter(id, { name: name.trim() }); setEdit(false) }
  return <>
    <Section title={`${PRESETS[m.preset].name}: что это даёт`} end={me ? `${big(me.users)} из ${big(me.room)} человек` : undefined}>
      <p class="note">{PRESETS[m.preset].hint}. Подключён через {m.link === 'sat' ? 'спутник, поэтому отвечает медленнее, питание от солнечных панелей' : `обычную сеть: ${m.place}`}.</p>
      {near?.map(x => <Row key={x.id} title={x.name} sub={x.st >= 3 ? 'сам сайт сейчас не работает' : x.now < x.before * 0.99 ? `для людей рядом, без вашего сервера ${ms(x.before)}` : 'сейчас без ускорения'} end={<span class={x.now < x.before * 0.99 ? 'ok' : ''}>{ms(x.now)}</span>} onClick={() => nav.open({ k: 'site', id: x.id })} />)}
    </Section>
    {!!me?.near.length && <Section title="Разгружает соседей">{me.near.map(x => objRow(x.id, <span class={x.relief > 0.0005 ? 'ok' : ''}>{x.relief > 0.0005 ? `−${pct(x.relief, x.relief < 0.1 ? 1 : 0)}` : '0%'}</span>, `занят на ${pct(x.load)}`))}<p class="note">Две стойки помогают городу, но не заменяют облачный регион.</p></Section>}
    <Section title="Изменить"><div class="acts">
      <Seg label="Размер" items={SIZES.map((s, i) => [i, s.name])} v={m.size} on={size => { sfx('build'); void sim.alter(id, { size: size as Mine['size'] }) }} />
      <div class="tags line">{PRESET_IDS.map(p => <button type="button" key={p} class={m.preset === p ? 'on' : ''} aria-pressed={m.preset === p} onClick={() => { feel('tap'); sfx('tap'); void sim.alter(id, { preset: p }) }}>{PRESETS[p].name}</button>)}</div>
      {edit ? <label class="find"><input value={name} maxLength={40} aria-label="Название" onInput={e => setName((e.target as HTMLInputElement).value)} onKeyDown={e => { if (e.key === 'Enter') rename() }} /><IconBtn icon={Check} label="Сохранить название" onClick={rename} /></label> : <Btn icon={Pencil} onClick={() => { setName(n.name); setEdit(true) }}>Переименовать</Btn>}
      <Btn icon={Move} hint="Коснитесь нового места на глобусе" onClick={move}>Перенести</Btn>
    </div></Section>
  </>
}
/** Tap on the globe while a small object is being placed. The sea is fine too: there is a satellite. */
export function aim(p: Placing, lat: number, lon: number) { const at = spot(live.v.w, lat, lon); ui.set({ placing: { ...p, a: { lat, lon, cc: at.cc, city: at.place } } }); G.v?.setPreview(null, [[lat, lon]]) }
export function MinePanel({ p }: { p: Placing }) {
  const own = use(live, v => v.w.nodes.reduce((a, n) => a + (n.mine ? 1 : 0), 0)), [busy, setBusy] = useState(false), at = p.a ? spot(live.v.w, p.a.lat, p.a.lon) : null, preset = p.preset ?? 'sites', rack = p.rack ?? 1, set = (x: Partial<Placing>) => ui.set({ placing: { ...ui.v.placing!, ...x } })
  const stop = () => { ui.set({ placing: null }); G.v?.setPreview(null); if (p.count) nav.root({ k: 'mine' }) }
  const go = () => {
    if (!p.a || busy) return; feel('heavy'); const { lat, lon } = p.a; if (p.move) { void sim.alter(p.move, { lat, lon }); G.v?.burst(lat, lon, 0.2); sfx('build'); ui.set({ placing: null }); G.v?.setPreview(null); nav.root({ k: 'object', id: p.move }); return }
    setBusy(true); void sim.place({ preset, size: rack, lat, lon, name: p.name?.trim() }).then(id => { setBusy(false); if (!id) return; G.v?.setPreview(null); set({ a: null, name: '', count: (p.count ?? 0) + 1 }) })
  }
  return <div class="dock place"><div class="panel">
    <b>{p.a ? p.a.city : p.count ? `Поставлено: ${p.count}. Можно ставить дальше` : p.move ? `Куда перенести «${p.name}»?` : 'Коснитесь места на глобусе'}</b>
    <small class="link-t">{at ? <>{at.link === 'sat' ? <Satellite size={15} /> : <Plug size={15} />}{at.link === 'sat' ? 'Связь через спутник, задержка больше' : at.far < 45 ? 'Подключим к городской сети' : `Протянем связь, ${Math.round(at.far)} км`}</> : p.move ? 'Переезд мгновенный' : `Суша или море, где угодно. Сейчас своих: ${own} из ${MINE_MAX}`}</small>
    {!p.move && <><div class="tags line">{PRESET_IDS.map(k => <button type="button" key={k} class={k === preset ? 'on' : ''} aria-pressed={k === preset} onClick={() => { feel('tap'); sfx('tap'); set({ preset: k as Preset }) }}>{PRESETS[k].name}</button>)}</div>
      <small>{PRESETS[preset].hint}</small><Seg label="Размер" items={SIZES.map((s, i) => [i, s.name])} v={rack} on={x => set({ rack: x as Mine['size'] })} />
      <label class="find"><input value={p.name ?? ''} maxLength={40} placeholder="Своё название, если хочется" aria-label="Название" onInput={e => set({ name: (e.target as HTMLInputElement).value })} /></label></>}
  </div><div class="two"><Btn onClick={stop}>{p.count ? 'Готово' : 'Отмена'}</Btn><Btn id="place" icon={p.move ? Move : MapPin} tone="main" class="big" disabled={!p.a || busy} sound={false} onClick={go}>{p.move ? 'Перенести' : 'Поставить'}</Btn></div></div>
}
