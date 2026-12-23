import { describe, expect, it } from 'vitest'
import { APPS, CATS, fnsOf } from '../src/data/apps'
import { hitLine } from '../src/sim/sites'
import type { Sim } from '../src/sim/sim'
import { D, H, load, M, play, quiet, sim, T0, world } from './helpers'

const idx = (id: string) => APPS.findIndex(a => a.id === id), ci = (cc: string) => world.countries.findIndex(c => c.cc === cc)
const off = (s: Sim, g: string) => { const ids = s.groupIds(g); s.switchObjects(ids, false, g); return ids }
const names = (s: Sim, min = 1) => s.sites.now().map((x, i) => [x, APPS[i].id] as const).filter(([x]) => x.world >= min).map(([, id]) => id)
const uses = (s: Sim, p: string) => APPS.filter((_, i) => [...s.sites.model.uses(i)].some(n => s.w.nodes[n].p === p || (p === 'dns' && s.w.nodes[n].t === 'dns'))).map(a => a.id)
const settle = (s: Sim) => { s.updateNet(); s.sites.drop() }

describe('список сайтов', () => {
  it('не меньше 60 сервисов, все серверы существуют, веса функций складываются', () => {
    expect(APPS.length).toBeGreaterThanOrEqual(60); expect(new Set(APPS.map(a => a.id)).size).toBe(APPS.length)
    for (const c of CATS) expect(APPS.filter(a => a.cat === c.id).length).toBeGreaterThan(5)
    const s = quiet(); for (let i = 0; i < APPS.length; i++) { expect(s.sites.model.uses(i).size).toBeGreaterThan(0); expect(fnsOf(APPS[i]).reduce((a, f) => a + f.w, 0)).toBeCloseTo(1, 1) }
  })
  it('в целом мире всё работает отлично в любой час', () => {
    for (let h = 0; h < 24; h += 6) { const s = quiet(7, T0 + h * H); for (const x of s.sites.now()) { expect(x.world).toBe(0); expect(x.bad).toBe(0); expect(x.users).toBeGreaterThan(10000) } }
  })
})

describe('страдают именно те сайты, которые зависят от отключённого', () => {
  for (const [p, must] of Object.entries({
    aws: ['reddit', 'slack', 'fortnite', 'signal', 'duolingo', 'amazon', 'twitch'], azure: ['outlook', 'teams', 'xbox', 'minecraft', 'bing', 'chatgpt'], gcp: ['spotify', 'discord', 'pokemongo', 'shopify'], oracle: ['zoom', 'uber', 'tiktok'], alibaba: ['aliexpress', 'genshin'],
    google: ['youtube', 'gmail', 'google', 'drive'], meta: ['whatsapp', 'instagram', 'facebook'], apple: ['icloud', 'appstore'], cloudflare: ['chatgpt', 'claude', 'discord', 'x', 'canva'], fastly: ['reddit', 'vimeo', 'github', 'nytimes'], akamai: ['disney', 'psn', 'tiktok', 'ebay'],
  })) it(p, () => {
    const s = quiet(), ids = off(s, 'p:' + p); settle(s); const hit = names(s), dep = uses(s, p)
    for (const m of must) expect(hit, m).toContain(m)
    for (const h of hit) expect(dep, h).toContain(h)
    // the cause named on the screen is the one that was switched off
    for (const m of must) { const c = s.sites.causes(idx(m))[0]; expect(c.id).toBe('p:' + p); expect(c.ids!.sort()).toEqual(ids.slice().sort()); expect(s.sites.explain(idx(m))).toMatch(/вы выключили/) }
  })
  it('корневые DNS: не открывается ничего, хотя серверы работают', () => {
    const s = quiet(); off(s, 'p:dns'); settle(s); const st = s.sites.now(); for (const x of st) expect(x.world).toBe(3)
    expect(s.sites.causes(idx('youtube'), ci('DE'))[0].id).toBe('p:dns'); const l = s.sites.chain(idx('youtube'), ci('DE')); expect(l.find(x => x.role === 'dns')!.st).toBe(3); expect(l.find(x => x.role === 'dc')!.st).toBe(0)
  })
  it('облака без известных сервисов никого не ломают', () => { const s = quiet(); off(s, 'p:hetzner'); settle(s); expect(names(s)).toEqual([]) })
})

describe('сбой действует по-разному', () => {
  it('отказ одного региона замечают в части стран', () => {
    const s = quiet(); off(s, 'cloud:azure:germanywestcentral'); settle(s); const x = s.sites.now()[idx('outlook')]
    expect(x.st[ci('DE')]).toBeGreaterThan(0); expect(x.st[ci('US')]).toBe(0); expect(x.st[ci('JP')]).toBe(0); expect(x.world).toBeLessThan(3)
    expect(s.sites.explain(idx('outlook'), ci('DE'))).toMatch(/Outlook .* в Германии, потому что вы выключили Microsoft Azure/)
  })
  it('кэш YouTube раздаёт ролики, а загрузка новых сломана', () => {
    const s = quiet(); off(s, 'p:google'); settle(s); const f = Object.fromEntries(s.sites.functions(idx('youtube'), ci('DE')).map(x => [x.id, x]))
    expect(f.upload.st).toBe(3); expect(f.watch.err).toBeLessThan(0.3); expect(f.quality.v).toBeGreaterThanOrEqual(720); expect(s.sites.now()[idx('youtube')].world).toBe(2)
  })
  it('авария ведёт к той же причине на экране сайта и лечится постепенно', () => {
    const s = quiet(), i = s.trigger('power', 'cloud:aws:us-east-1')!; settle(s); const k = idx('slack'), a = s.sites.now()[k].e
    expect(a).toBeGreaterThan(0.4); const c = s.sites.causes(k)[0]; expect(c.inc).toBe(i.id); expect(c.id).toBe('cloud:aws:us-east-1'); expect(s.sites.explain(k)).toContain('пропало электричество')
    s.fix(i.id); s.detour(i.id); const seen: number[] = []; for (let q = 0; q < 60 && s.s.incidents.length; q++) { play(s, 30 * M, 60000); seen.push(s.sites.now()[k].e) }
    expect(seen.some(v => v > 0.02 && v < a - 0.05)).toBe(true); expect(seen.at(-1)).toBeLessThan(0.01); expect(names(s)).toEqual([])
  })
  it('обрыв кабеля мешает там, где он нужен', () => {
    const s = quiet(); s.trigger('anchor', s.w.cables.find(c => c.lands.length)!.id); const list = s.sites.live(); expect(list[0].sea).toBe(true); expect(list[0].by!.length).toBeGreaterThan(0)
    const n = quiet(); for (const i of ['EG', 'YE']) void i; off(n, 'cables'); settle(n); const x = n.sites.now()[idx('whatsapp')]; expect(x.bad).toBeGreaterThan(40); expect(n.sites.causes(idx('whatsapp'))[0].id).toBe('cables')
  })
  it('перегруженный дата-центр замедляет сайт', () => {
    const s = quiet(), k = s.w.nodeIdx.get('cloud:azure:germanywestcentral')!; s.load.load[k] = 1.2; settle(s); const x = s.sites.now()[idx('outlook')]; expect(x.st[ci('DE')]).toBeGreaterThan(0)
    expect(s.sites.causes(idx('outlook'), ci('DE'))[0].kind).toBe('load'); expect(s.sites.explain(idx('outlook'), ci('DE'))).toContain('перегружен дата-центр')
  })
  it('страна отключена: там не работает ничего', () => { const s = quiet(); off(s, 'c:DE'); settle(s); for (const x of s.sites.now()) if (x.st[ci('DE')] < 9) expect(x.st[ci('DE')]).toBe(3); expect(s.sites.causes(idx('google'), ci('DE'))[0].id).toBe('c:DE') })
})

describe('прогноз, журнал и история', () => {
  it('прогноз называет те же сайты, которые пострадают на самом деле', () => {
    for (const g of ['p:gcp', 'cloud:aws:us-east-1', 'p:cloudflare', world.nodes.find(n => n.p === 'akamai')!.id, 'c:JP']) {
      const s = quiet(), ids = s.groupIds(g);
      const f = s.forecast(ids).sites, before = s.sites.now().slice(); s.switchObjects(ids, false, g); s.sites.drop(); const now = s.sites.now()
      const real = now.map((x, i) => ({ id: APPS[i].id, w: x.world, any: [...x.st].some((v, c) => v < 9 && v > before[i].st[c]) })).filter(x => x.any)
      expect(f.map(x => x.id).sort()).toEqual(real.map(x => x.id).sort()); for (const x of f) expect(x.world).toBe(real.find(y => y.id === x.id)!.w)
    }
  })
  it('список в уведомлении и на экране сбоя один и тот же и не зависит от хода ремонта', () => {
    const s = quiet(), i = s.trigger('fire', 'cloud:azure:westeurope')!, a = hitLine(s.sites.ofIncidentHits(i)); expect(a).toMatch(/Outlook|Teams|Xbox/); s.fix(i.id); play(s, 5 * H, 60000); s.sites.drop()
    const b = load(JSON.stringify(s.s)); expect(hitLine(b.sites.ofIncidentHits(b.s.incidents.find(x => x.id === i.id)!))).toBe(a)
  })
  it('uptime сайта падает только у пострадавших и сходится с выключением', () => {
    const s = quiet(); play(s, 2 * H, 6000); off(s, 'p:aws'); play(s, 2 * H, 6000); const up = (id: string) => s.journal.stats('a:' + id).uptime
    expect(up('slack')).toBeLessThan(0.6); expect(up('slack')).toBeGreaterThan(0.45); expect(up('whatsapp')).toBe(1); expect(s.journal.stats('a:slack').status).not.toBe('ok')
    const p = s.metrics.series('a:slack', 0, s.s.time - 4 * H, s.s.time); expect(Math.max(...p.map(x => x.v))).toBeGreaterThan(0.8); expect(Math.min(...p.map(x => x.v))).toBeLessThan(0.01)
  })
  it('после полного ремонта и включения все сайты снова в норме', () => {
    const s = quiet(3); for (const g of ['p:aws', 'p:dns', 'c:BR', 'cables']) off(s, g); s.trigger('update', 'cloud:gcp:europe-west1'); s.trigger('ddos', s.w.nodes.find(n => n.p === 'cloudflare')!.id); s.breakSite('youtube'); s.breakSite('outlook:send'); play(s, H, 60000)
    s.allOn(); s.fixAll(); for (const k of Object.keys(s.s.breaks!)) s.mendSite(k); play(s, 3 * D, 600000); expect(s.s.incidents.length).toBe(0); s.flow(); s.updateNet()
    for (const x of s.sites.now()) { expect(x.world).toBe(0); expect(x.bad).toBe(0) }
  })
})

describe('поломка руками', () => {
  it('одна функция и весь сайт', () => {
    const s = quiet(); s.breakSite('youtube:upload'); let f = s.sites.functions(idx('youtube'), ci('DE')); expect(f.find(x => x.id === 'upload')!.st).toBe(3); expect(f.find(x => x.id === 'watch')!.st).toBe(0)
    s.breakSite('youtube'); expect(s.sites.now()[idx('youtube')].world).toBe(3); expect(s.sites.causes(idx('youtube'))[0].id).toBe('a:youtube'); expect(names(s)).toEqual(['youtube'])
    s.mendSite('youtube'); s.mendSite('youtube:upload'); const seen: number[] = []; for (let q = 0; q < 30; q++) { play(s, 3 * M, 6000); seen.push(s.sites.now()[idx('youtube')].e) } expect(seen.some(v => v > 0.1 && v < 0.9)).toBe(true); expect(s.s.breaks).toEqual({}); expect(names(s)).toEqual([])
    f = s.sites.functions(idx('youtube'), ci('DE')); expect(f.every(x => x.st === 0)).toBe(true); expect(s.s.journal.filter(e => e.t.startsWith('a:')).every(e => e.b > 0)).toBe(true)
  })
})

describe('сохранения', () => {
  it('мир версии 1.0 без новых полей открывается и продолжается', () => {
    const s = sim(5); play(s, 6 * H, 60000); const old = JSON.parse(JSON.stringify(s.s)); delete old.breaks; delete old.bells; for (const e of old.journal) delete e.ap
    const b = load(JSON.stringify(old)); play(b, 2 * H, 60000); b.breakSite('claude'); b.mendSite('claude'); play(b, 2 * H, 60000); expect(b.sites.now().length).toBe(APPS.length)
  })
})
