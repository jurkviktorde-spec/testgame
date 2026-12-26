import type { KindDef } from './kinds'
import { hash01 } from './rng'
import type { Own } from '../lab/types'
import type { Atk, AttackKind, Defence, Guard, Incident, IncidentKind, NodeType } from './types'

/**
 * Attacks are pure game mechanics: stages, buttons and numbers. There are no real groups, countries, commands or weaknesses here.
 * Every attack goes through suspicious activity → break-in → spreading → damage → recovery. The earlier it is stopped, the less is lost.
 */
const MIN = 60000, H = 60
export const ATTACKS: AttackKind[] = ['ddos', 'ransom', 'hack', 'theft', 'hijack', 'spoof', 'phish', 'botnet', 'supply', 'wiper', 'brute', 'insider']
export const STAGES = ['Подозрительная активность', 'Проникновение', 'Распространение', 'Ущерб', 'Восстановление'] as const
export const GROUPS = ['Ржавый Чайник', 'Ночные Тапки', 'Клуб Сломанных Мышек', 'Тихий Пиксель', 'Банда Серого Роутера', 'Кислый Кефир', 'Общество Забытых Паролей', 'Пластилиновый Ворон', 'Двоичные Ёжики', 'Отряд «Пыльный Вентилятор»']

/** stop: the attackers are thrown out after so many minutes; cut: nothing spreads any more, the object is offline until it is clean; damp: hostile requests and harm fall to a share;
 *  slow: the stages last longer; heal: the copy is unrolled; find: the source is found, some attacks end with that. */
interface Effect { e: 'stop' | 'cut' | 'damp' | 'slow' | 'heal' | 'find'; min: [number, number]; k?: number; ends?: boolean; hint: string }
interface AttackDef {
  name: string; title: string; weight: number; targets: NodeType[]; k: number; stages: [number, number][] /* minutes */; texts: [string, string, string, string]
  mal: number; loot: number /* share of people whose records can be stolen */; rec: [number, number] /* hours of recovery without copies, 0 = nothing to repair */; copy: number /* share of that time with good copies */; spread: [number, number]; guards: Partial<Record<Guard, number>> /* how much weaker the attack becomes */
  acts: Partial<Record<Defence, Effect>>; causes: string[]
}
const find = (ends = false, min: [number, number] = [25, 70]): Effect => ({ e: 'find', min, ends, hint: ends ? 'Источник атаки отключат, и поток закончится. Группа затихнет на две недели' : 'Узнаем, кто это и как вошёл: ремонт пойдёт быстрее, а группа затихнет на две недели' })
export const ATK: Record<AttackKind, AttackDef> = {
  ddos: {
    name: 'DDoS-атака', title: 'DDoS-атака на', weight: 34, targets: ['cloud', 'cdn', 'ix', 'dns', 'dc'], k: 0.6, stages: [[2, 8], [4, 14], [8, 35], [20, 1200]], mal: 0.95, loot: 0, rec: [0, 0], copy: 1, spread: [0, 0], guards: { filter: 0.4 },
    texts: ['Запросов чуть больше обычного, и они странно одинаковые', 'Пошёл поток мусорных запросов', 'Поток растёт, люди стоят в очереди', 'Серверы захлёбываются, сайты не открываются'],
    causes: ['Тысячи чужих устройств разом стучатся в одну дверь', 'Кто-то включил поток мусорных запросов'],
    acts: { repel: { e: 'stop', min: [6, 20], hint: 'Отсеем ботов и пустим людей обратно. Займёт 6–20 минут' }, shield: { e: 'damp', min: [2, 2], k: 0.2, hint: 'За 2 минуты срежет 80% мусора. Сайты станут чуть медленнее' }, isolate: { e: 'cut', min: [20, 40], hint: 'Атака ударит в пустоту, но объект временно отключится' }, trace: find(true, [35, 80]) },
  },
  ransom: {
    name: 'Вирус-вымогатель', title: 'Вирус-вымогатель:', weight: 9, targets: ['cloud', 'dc'], k: 0.7, stages: [[15, 70], [25, 100], [60, 240], [2880, 7200]], mal: 0.12, loot: 0.02, rec: [120, 432], copy: 0.13, spread: [2, 5], guards: { copy: 1, patch: 0.7, twofa: 0.85 },
    texts: ['Одна программа вдруг читает слишком много файлов', 'Вирус закрепился на первых серверах', 'Вирус переходит на соседние серверы', 'Файлы зашифрованы, на экранах требование выкупа'],
    causes: ['Вирус запирает файлы и требует выкуп', 'Программа-вымогатель пробралась на серверы'],
    acts: { repel: { e: 'stop', min: [25, 65], hint: 'Выгоним вирус. Если файлы уже заперты, их ещё придётся вернуть из копии' }, isolate: { e: 'cut', min: [30, 80], hint: 'Вирус не пойдёт дальше, но объект временно отключится' }, restore: { e: 'heal', min: [30, 60], hint: 'Вернём файлы из копии. Потеряем то, что изменилось после неё' }, passwords: { e: 'slow', min: [5, 5], k: 2.5, hint: 'Вирусу будет в 2,5 раза труднее перейти на соседей. Сотрудники войдут заново' }, shield: { e: 'slow', min: [2, 2], k: 1.8, hint: 'Перекроет вирусу связь с хозяевами, он пойдёт почти вдвое медленнее' }, trace: find() },
  },
  hack: {
    name: 'Взлом сервера', title: 'Взлом:', weight: 14, targets: ['cloud', 'dc', 'cdn'], k: 0.4, stages: [[10, 50], [15, 60], [30, 150], [240, 1440]], mal: 0.1, loot: 0.05, rec: [6, 30], copy: 0.25, spread: [1, 3], guards: { patch: 0.6, twofa: 0.7, copy: 0.95 },
    texts: ['Кто-то подбирает вход среди ночи', 'Чужой вошёл на сервер', 'Чужой осматривается и идёт на соседние серверы', 'Настройки испорчены, часть сайтов показывает ерунду'],
    causes: ['Посторонние вошли на сервер', 'Чужие хозяйничают на серверах'],
    acts: { repel: { e: 'stop', min: [15, 45], hint: 'Найдём чужих и закроем за ними дверь. 15–45 минут' }, passwords: { e: 'stop', min: [8, 20], hint: 'Чужих выбросит из системы. Сотрудникам придётся войти заново' }, isolate: { e: 'cut', min: [20, 60], hint: 'Чужие не пойдут дальше, но объект временно отключится' }, restore: { e: 'heal', min: [20, 50], hint: 'Вернём настройки, какими они были до взлома' }, trace: find() },
  },
  theft: {
    name: 'Кража данных', title: 'Кража данных:', weight: 11, targets: ['cloud', 'dc'], k: 0.22, stages: [[15, 60], [20, 70], [30, 120], [180, 1080]], mal: 0.2, loot: 0.6, rec: [0, 0], copy: 1, spread: [0, 2], guards: { twofa: 0.55, patch: 0.75 },
    texts: ['Ночью кто-то открыл базу, которую обычно не трогают', 'Чужой добрался до базы', 'Данные собирают в одну кучу', 'Записи людей утекают наружу'],
    causes: ['Из базы утекают записи людей', 'Кто-то выносит данные через чёрный ход'],
    acts: { repel: { e: 'stop', min: [15, 40], hint: 'Закроем утечку и выгоним воров. 15–40 минут' }, passwords: { e: 'stop', min: [8, 18], hint: 'Украденные ключи перестанут работать. Сотрудники войдут заново' }, shield: { e: 'damp', min: [2, 2], k: 0.35, hint: 'Утечка станет втрое меньше, сайты чуть медленнее' }, isolate: { e: 'cut', min: [20, 45], hint: 'Наружу не уйдёт ни байта, но объект временно отключится' }, trace: find() },
  },
  hijack: {
    name: 'Перехват маршрутов', title: 'Перехват маршрутов:', weight: 8, targets: ['net', 'ix'], k: 0.45, stages: [[3, 12], [5, 20], [10, 40], [40, 600]], mal: 0.35, loot: 0.03, rec: [0, 0], copy: 1, spread: [0, 2], guards: { filter: 0.6, patch: 0.85 },
    texts: ['Данные вдруг пошли длинной дорогой', 'Чужая сеть объявила наши адреса своими', 'Всё больше сетей верят чужим указателям', 'Данные миллионов людей едут не туда'],
    causes: ['Кто-то переставил дорожные указатели интернета (BGP)', 'Чужая сеть выдаёт себя за нашу'],
    acts: { repel: { e: 'stop', min: [8, 25], hint: 'Вернём верные указатели. Соседние сети поверят им за 8–25 минут' }, shield: { e: 'damp', min: [5, 5], k: 0.3, hint: 'Сети начнут проверять указатели, чужим поверят втрое реже' }, isolate: { e: 'cut', min: [10, 30], hint: 'Чужие маршруты не пойдут дальше, но узел временно отключится' }, trace: find(true, [30, 70]) },
  },
  spoof: {
    name: 'Подмена DNS', title: 'Подмена DNS:', weight: 9, targets: ['dns', 'cloud', 'cdn'], k: 0.45, stages: [[4, 20], [6, 25], [15, 60], [60, 720]], mal: 0.25, loot: 0.08, rec: [1.5, 6], copy: 0.3, spread: [0, 2], guards: { twofa: 0.7, copy: 0.95 },
    texts: ['Несколько адресов отвечают не так, как вчера', 'В адресной книге появились чужие записи', 'Чужие адреса расходятся по миру', 'Людей приводит на поддельные сайты'],
    causes: ['В адресной книге интернета подменили страницы', 'Вместо сайтов открываются подделки'],
    acts: { repel: { e: 'stop', min: [10, 30], hint: 'Уберём чужие записи. 10–30 минут' }, restore: { e: 'heal', min: [10, 25], hint: 'Вернём адресную книгу из копии' }, shield: { e: 'damp', min: [3, 3], k: 0.4, hint: 'Поддельные ответы отсеются, большинство людей попадёт куда надо' }, passwords: { e: 'slow', min: [3, 3], k: 2.2, hint: 'Новые подмены пойдут вдвое медленнее. Сотрудники войдут заново' }, trace: find() },
  },
  phish: {
    name: 'Фишинг сотрудников', title: 'Фишинг сотрудников:', weight: 15, targets: ['cloud', 'dc', 'ix', 'net'], k: 0.2, stages: [[10, 45], [15, 60], [40, 180], [180, 900]], mal: 0.08, loot: 0.15, rec: [2, 8], copy: 0.5, spread: [1, 3], guards: { twofa: 0.3 },
    texts: ['Сотрудники получили странные письма от «начальника»', 'Кто-то поверил письму и отдал пароль', 'С украденной почты пишут остальным', 'Чужие пользуются рабочими учётками'],
    causes: ['Поддельные письма выманивают пароли у сотрудников', 'Письмо от «директора» оказалось ловушкой'],
    acts: { passwords: { e: 'stop', min: [5, 15], hint: 'Украденные пароли станут бесполезны. Все войдут заново' }, repel: { e: 'stop', min: [15, 40], hint: 'Уберём письма и закроем чужие входы. 15–40 минут' }, isolate: { e: 'cut', min: [15, 35], hint: 'Чужие не пройдут дальше, но объект временно отключится' }, trace: find() },
  },
  botnet: {
    name: 'Ботнет', title: 'Ботнет напал на', weight: 10, targets: ['cloud', 'cdn', 'ix', 'dc'], k: 0.55, stages: [[10, 40], [15, 50], [30, 120], [60, 1300]], mal: 0.8, loot: 0, rec: [0, 0], copy: 1, spread: [3, 6], guards: { filter: 0.45, patch: 0.8 },
    texts: ['Чайники и камеры болтают больше обычного', 'Заражённые устройства получают команды', 'Ботнет растёт и пробует силы', 'Армия устройств бьёт по серверам'],
    causes: ['Заражённые камеры и чайники собрались в армию', 'Чужая армия устройств проснулась'],
    acts: { shield: { e: 'damp', min: [2, 2], k: 0.25, hint: 'За 2 минуты отсечёт три четверти ботов. Сайты чуть медленнее' }, repel: { e: 'stop', min: [20, 60], hint: 'Отключим ботов одного за другим. 20–60 минут' }, isolate: { e: 'cut', min: [25, 50], hint: 'Новые серверы не заразятся, но объект временно отключится' }, trace: find(true, [40, 90]) },
  },
  supply: {
    name: 'Заражённое обновление', title: 'Заражённое обновление:', weight: 5, targets: ['cloud', 'dc', 'cdn'], k: 0.55, stages: [[20, 80], [15, 50], [30, 120], [600, 2880]], mal: 0.1, loot: 0.05, rec: [30, 110], copy: 0.2, spread: [3, 6], guards: { patch: 0.75, copy: 0.95 },
    texts: ['Свежее обновление делает то, чего не обещало', 'Вместе с обновлением приехала чужая программа', 'Заражённое обновление ставят всё новые серверы', 'Серверы с обновлением перестают отвечать'],
    causes: ['В обычное обновление подложили чужую программу', 'Обновление приехало с сюрпризом'],
    acts: { restore: { e: 'heal', min: [25, 50], hint: 'Вернём версию до заражения. Свежие изменения пропадут' }, isolate: { e: 'cut', min: [25, 60], hint: 'Обновление не поедет дальше, но объект временно отключится' }, repel: { e: 'stop', min: [30, 80], hint: 'Отзовём обновление и вычистим серверы. 30–80 минут' }, passwords: { e: 'slow', min: [4, 4], k: 2, hint: 'Чужой программе вдвое труднее идти дальше. Сотрудники войдут заново' }, trace: find() },
  },
  wiper: {
    name: 'Стиратель данных', title: 'Стиратель данных:', weight: 4, targets: ['cloud', 'dc'], k: 0.8, stages: [[15, 60], [15, 60], [20, 90], [2880, 8600]], mal: 0.1, loot: 0, rec: [96, 400], copy: 0.18, spread: [2, 6], guards: { copy: 1, patch: 0.7, twofa: 0.8 },
    texts: ['Ночью кто-то проверяет, где лежат резервные копии', 'Чужая программа ждёт своего часа на первых серверах', 'Программа расходится по соседним серверам', 'Диски пустеют один за другим'],
    causes: ['Чужая программа стирает всё, до чего дотянется', 'Кто-то решил оставить после себя чистые диски'],
    acts: { isolate: { e: 'cut', min: [15, 45], hint: 'Остальные диски уцелеют, но объект временно отключится' }, repel: { e: 'stop', min: [30, 75], hint: 'Остановим программу. Стёртое придётся возвращать из копий' }, restore: { e: 'heal', min: [40, 80], hint: 'Вернём данные из копии. Потеряем то, что изменилось после неё' }, passwords: { e: 'slow', min: [5, 5], k: 2.2, hint: 'Программе будет вдвое труднее идти дальше. Сотрудники войдут заново' }, trace: find() },
  },
  brute: {
    name: 'Подбор паролей', title: 'Подбор паролей:', weight: 9, targets: ['cloud', 'dc', 'cdn'], k: 0.18, stages: [[5, 30], [20, 90], [30, 150], [120, 900]], mal: 0.45, loot: 0.22, rec: [0, 0], copy: 1, spread: [0, 1], guards: { twofa: 0.25, filter: 0.7 },
    texts: ['Тысячи неудачных попыток входа за минуту', 'Несколько паролей подошли', 'С чужих входов заходят всё чаще', 'Чужие хозяйничают в тысячах учёток'],
    causes: ['Кто-то перебирает пароли из старых утечек', 'Один и тот же пароль на всех сайтах снова подвёл людей'],
    acts: { passwords: { e: 'stop', min: [6, 18], hint: 'Попросим всех сменить пароль. Подобранные перестанут работать' }, shield: { e: 'damp', min: [2, 2], k: 0.25, hint: 'После пяти ошибок вход закроется на время' }, repel: { e: 'stop', min: [15, 45], hint: 'Отсечём чужие адреса. 15–45 минут' }, isolate: { e: 'cut', min: [15, 35], hint: 'Вход закроется для всех, объект временно отключится' }, trace: find() },
  },
  insider: {
    name: 'Свой человек внутри', title: 'Свой человек внутри:', weight: 3, targets: ['cloud', 'dc', 'ix', 'net'], k: 0.5, stages: [[60, 300], [20, 80], [30, 120], [180, 1400]], mal: 0.05, loot: 0.35, rec: [8, 40], copy: 0.3, spread: [0, 2], guards: { twofa: 0.8, copy: 0.95 },
    texts: ['Сотрудник открывает то, что ему не нужно по работе', 'Лишние права выданы ночью', 'Данные копируют на чужой диск', 'Настройки испорчены изнутри'],
    causes: ['Один из сотрудников помогает чужим', 'Дверь открыли изнутри'],
    acts: { passwords: { e: 'stop', min: [8, 25], hint: 'Заберём лишние права. Сотрудники войдут заново' }, repel: { e: 'stop', min: [25, 70], hint: 'Найдём, кто это, и закроем доступ. 25–70 минут' }, restore: { e: 'heal', min: [20, 50], hint: 'Вернём настройки из копии' }, isolate: { e: 'cut', min: [20, 50], hint: 'Ничего больше не вынесут, но объект временно отключится' }, trace: find() },
  },
}
export const DEFENCE_NAME: Record<Defence, string> = { repel: 'Отразить', isolate: 'Изолировать', shield: 'Включить щит', passwords: 'Сменить пароли', restore: 'Восстановить из копии', trace: 'Найти источник' }
export const GUARD: Record<Guard, { name: string; text: string; hours: [number, number] }> = {
  filter: { name: 'Фильтр DDoS', text: 'Мусорных запросов доходит вдвое меньше', hours: [0.4, 1.5] }, copy: { name: 'Резервные копии', text: 'После вируса файлы вернутся в разы быстрее', hours: [1, 5] },
  patch: { name: 'Обновления', text: 'Меньше дыр, взлом идёт медленнее', hours: [0.4, 2] }, twofa: { name: 'Двухфакторный вход', text: 'Украденного пароля уже мало', hours: [0.3, 1.2] },
}
export const isAttack = (k: IncidentKind): k is AttackKind => (ATTACKS as string[]).includes(k)
export const threat = (people: number) => (people < 1e5 ? 1 : people < 1e6 ? 2 : people < 1e7 ? 3 : people < 5e7 ? 4 : 5)
export const THREAT = ['', 'низкая', 'заметная', 'высокая', 'очень высокая', 'чрезвычайная']

/** How the rest of the simulation sees attacks: the same table as for breakages. They never appear among random breakages (weight 0). */
export const ATTACK_KINDS = Object.fromEntries(ATTACKS.map(k => { const d = ATK[k]; return [k, { name: d.name, weight: 0, targets: d.targets, k: d.k, hours: [0.1, 720], duty: [1, 1], bypass: [5, 5], bk: 0, causes: d.causes, stages: [['work', 'Отбиваем атаку', 1]], methods: [{ id: 'repel', name: 'Отразить', hint: d.acts.repel?.hint ?? '', dur: 0, trust: 0, wear: 0, crew: 'remote' }] } satisfies KindDef] })) as unknown as Record<AttackKind, KindDef>

const span = ([a, b]: [number, number], u: number) => a * (b / Math.max(0.01, a)) ** u
/** The plan of an attack. Protection prepared in advance makes it slower and weaker, never impossible. */
export function makeAtk(kind: AttackKind, r: number, guard: Atk['guard'], people: number, neighbours: string[], group: number): Atk {
  const d = ATK[kind], u = (k: string) => hash01(`${r.toFixed(6)}:${k}`), g = Object.entries(d.guards).reduce((a, [k, v]) => (guard[k as Guard] ? a * v : a), 1), slower = 1 + (1 - g) * 1.6
  const st = d.stages.map((x, i) => Math.round(span(x, u('d' + i)) * (i < 3 ? slower : 1) * MIN)) as Atk['d'], n = Math.min(neighbours.length, Math.round(d.spread[0] + (d.spread[1] - d.spread[0]) * u('n')))
  const inf = neighbours.slice(0, n).map((id, i) => ({ id, t: Math.round(st[0] + st[1] + st[2] * ((i + 0.3 + 0.6 * u('i' + i)) / Math.max(1, n))) }))
  return { group, d: st, duty: Math.round(st[0] + st[1] + st[2] + (kind === 'ddos' ? 6 : 14 + 60 * u('duty')) * MIN), inf, guard, acts: {}, rec: d.rec[1] ? Math.round(span(d.rec, u('rec')) * H * MIN * (guard.copy ? d.copy : 1)) : 0, mal: +(d.mal * (0.75 + 0.25 * u('mal')) * (guard.filter && d.guards.filter ? d.guards.filter : 1)).toFixed(3), loot: Math.round(people * d.loot * (0.3 + 0.7 * u('loot')) * (guard.twofa ? 0.7 : 1)) }
}

export interface Course {
  /** moments when something changes, with the values there; straight lines in between */ t: number[]; harm: number[] /* share of the full impact */; hw: number[] /* share of the target that is down */; mal: number[]; loot: number[]
  stage: [number, number][] /* moment, stage 0..4 */; over: number /* attackers are out */; end: number; hits: number[] /* when each neighbour is infected, Infinity = never */; heal: number /* when the recovery started, 0 = nothing to recover */; peak: number; found: number; clean: number /* when the neighbours are clean */
}
const known = new WeakMap<object, { key: string; c: Course }>()
export const actMs = (i: Pick<Incident, 'kind' | 'r'>, a: Defence) => { const e = ATK[i.kind as AttackKind].acts[a]; return e ? Math.round((e.min[0] + (e.min[1] - e.min[0]) * hash01(`${i.r.toFixed(6)}:${a}`)) * MIN) : 0 }
/** How long it takes to calm down when nothing is broken. */
export const quickMs = (a: Atk) => Math.max(3 * MIN, Math.min(18 * MIN, a.d[1] * 0.4))
/** What the crew on duty does when nobody has answered. */
export const dutyAct = (i: Pick<Incident, 'kind'>): Defence => { const x = ATK[i.kind as AttackKind].acts; return x.restore ? 'restore' : x.repel ? 'repel' : 'isolate' }
/** Everything about an attack follows from its plan and from the pressed buttons. */
export function courseOf(i: Pick<Incident, 'kind' | 'r' | 'at' | 'atk'>): Course {
  const a = i.atk!, o = a.own, key = `${i.at}|${JSON.stringify(a.acts)}${o ? `${o.more}|${o.swap}|${o.leave}` : ''}`, have = known.get(a); if (have?.key === key) return have.c
  const def = ATK[i.kind as AttackKind], T0 = i.at, T1 = a.d[0], T2 = T1 + a.d[1], T3 = T2 + a.d[2], T4 = T3 + a.d[3], full = T3 + Math.min(a.d[3] * 0.3, 60 * MIN), rest = T4 + 10 * MIN
  const done = (Object.keys(a.acts) as Defence[]).map(k => ({ k, at: a.acts[k]! - T0, ms: actMs(i, k) * (a.rush ?? 1), e: def.acts[k]! })).filter(x => x.e).sort((x, y) => x.at - y.at)
  // the attack's own course runs slower after some answers
  const slow = [...done.filter(x => x.e.e === 'slow').map(x => ({ at: x.at + x.ms, k: x.e.k! })), ...(o?.more ? [{ at: o.more - T0, k: 0.5 }] : [])].sort((x, y) => x.at - y.at), own = (t: number) => { let v = 0, p = 0, rate = 1; for (const s of slow) { const x = Math.max(s.at, p); if (t <= x) break; v += (x - p) * rate; p = x; rate /= s.k } return v + (t - p) * rate }
  const real = (o: number) => { let v = 0, p = 0, rate = 1; for (const s of slow) { const x = Math.max(s.at, p), n = v + (x - p) * rate; if (o <= n) break; v = n; p = x; rate /= s.k } return p + (o - v) / rate }
  const cut = done.find(x => x.e.e === 'cut'), heal = done.find(x => x.e.e === 'heal'), stops = done.filter(x => x.e.e === 'stop' || x.e.e === 'cut' || (x.e.e === 'find' && x.e.ends)).map(x => x.at + x.ms).concat(o?.leave ? [o.leave - T0 + 2 * MIN] : []), foundAt = done.filter(x => x.e.e === 'find').map(x => x.at + x.ms)[0] ?? Infinity
  const r1 = real(T1), r2 = real(T2), r3 = real(T3), rFull = real(full), r4 = real(T4), freeze = cut ? cut.at : Infinity
  let out = Math.min(r4, ...stops); const early = heal ? heal.at + heal.ms : Infinity
  const hurtBefore = (t: number) => a.rec > 0 && Math.min(t, freeze) >= r3 // files are already locked, settings already broken
  if (heal) out = Math.min(out, hurtBefore(heal.at) ? heal.at : Math.min(early, Math.max(heal.at, hurtBefore(early) ? r3 : early)))
  const broken = hurtBefore(out), begin = broken ? (heal && heal.at <= out ? out : heal ? Math.max(out, heal.at) : out + 45 * MIN * (a.rush ?? 1)) : 0, begun = heal && broken ? Math.min(begin, Math.max(out, heal.at)) : begin
  const inf = a.inf.map(x => { const t = real(x.t); return t < Math.min(out, freeze) ? T0 + t : Infinity }), many = 1 + inf.filter(x => x < Infinity).length * 0.06
  const recMs = broken ? a.rec * many * (cut ? 0.7 : 1) * (foundAt < Infinity ? 0.85 : 1) : 0, quick = quickMs(a), end = Math.round(broken ? begun + recMs : Math.min(out + quick, Math.max(out + MIN, r4 === out ? real(rest) : Infinity)))
  const base = (o: number) => { const l = (x0: number, y0: number, x1: number, y1: number) => y0 + ((y1 - y0) * (o - x0)) / Math.max(1, x1 - x0); return o <= 0 ? 0 : o < T1 ? l(0, 0, T1, 0.015) : o < T2 ? l(T1, 0.015, T2, 0.13) : o < T3 ? l(T2, 0.13, T3, 0.5) : o < full ? l(T3, 0.5, full, 1) : 1 }
  const damps = done.filter(x => x.e.e === 'damp').map(x => ({ a: x.at, b: x.at + x.ms, k: x.e.k! })), swap = o?.swap ? o.swap - T0 : Infinity, damp = (t: number) => damps.reduce((v, d) => { const x = t <= d.a ? 1 : t >= d.b ? d.k : 1 - ((1 - d.k) * (t - d.a)) / (d.b - d.a); return v * (d.a < swap && t > swap ? x + (1 - x) * 0.7 * Math.min(1, (t - swap) / (3 * MIN)) : x) }, 1)
  const calm = (t: number) => base(own(Math.min(t, freeze))) * damp(t), off = (t: number) => (cut && t >= cut.at + 1 && t < out ? 1 : 0), last = Math.max(calm(out), off(out - 1) ? 0.45 : 0)
  const harm = (t: number) => (t >= end ? 0 : t < out ? Math.max(calm(t), off(t) * 0.45) : broken ? last * (t <= begun ? 1 : 1 - (t - begun) / Math.max(1, end - begun)) : last * (1 - (t - out) / Math.max(1, end - out)))
  const breaks = def.rec[1] > 0, hw = (t: number) => { const v = off(t) ? 1 : breaks ? Math.max(0, harm(t) - 0.1) / 0.9 : 0; return t >= out && !broken && cut ? Math.max(v, 1 - (t - out) / Math.max(1, end - out)) * (t >= end ? 0 : 1) : v }
  const mal = (t: number) => (t >= out + 2 * MIN || t <= 0 ? 0 : a.mal * (base(own(Math.min(t, freeze + 1e12))) * 0.94 + 0.06 * Math.min(1, t / Math.max(1, T1))) * damp(t) * (t > out ? 1 - (t - out) / (2 * MIN) : 1))
  // stolen records grow while the thieves are inside, from the spreading stage on
  const steal = (p: number, q: number) => { const s0 = own(p), s1 = own(q), A = T2, B = T3 + a.d[3] * 0.5; return Math.max(0, Math.min(1, (s1 - A) / Math.max(1, B - A)) - Math.max(0, Math.min(1, (s0 - A) / Math.max(1, B - A)))) }
  const pts = [...new Set([0, r1, r2, r3, rFull, out, out + 2 * MIN, begun, end, ...(cut ? [cut.at, cut.at + 1] : []), ...slow.map(x => x.at), ...damps.flatMap(d => [d.a, d.b]), ...(swap < Infinity ? [swap, swap + 3 * MIN] : [])].map(Math.round))].filter(t => t >= 0 && t <= end).sort((x, y) => x - y)
  let L = 0; const loot = pts.map((t, k) => { if (k && a.loot) { const p = pts[k - 1], q = Math.min(t, out, freeze); if (q > p) L += steal(p, q) * damp((p + q) / 2) } return Math.round(L * a.loot) })
  const stage: [number, number][] = [[T0, 0]]; for (const [k, t] of [[1, r1], [2, r2], [3, r3]]) if (t < Math.min(out, freeze)) stage.push([T0 + Math.round(t), k]); stage.push([T0 + Math.round(out), 4])
  const hv = pts.map(harm); const c: Course = { t: pts.map(t => t + T0), harm: hv, hw: pts.map(hw), mal: pts.map(mal), loot, stage, over: T0 + Math.round(out), end: T0 + Math.round(end), hits: inf.map(Math.round), heal: broken ? T0 + Math.round(begun) : 0, peak: Math.max(...hv), found: T0 + foundAt, clean: broken ? T0 + Math.round(begun + recMs * 0.6) : T0 + Math.round(out + (end - out) * 0.5) }
  known.set(a, { key, c }); return c
}
export function valueAt(c: Course, v: number[], t: number): number {
  const T = c.t; if (t <= T[0]) return v[0]; if (t >= T[T.length - 1]) return v[v.length - 1]; let k = 1; while (T[k] < t) k++; return v[k - 1] + ((v[k] - v[k - 1]) * (t - T[k - 1])) / Math.max(1, T[k] - T[k - 1])
}
export function stageAt(c: Course, t: number): number { let s = 0; for (const [x, k] of c.stage) if (t >= x) s = k; return s }
/** Whether a button would still do something, and if not, why. */
export function canAct(i: Incident, a: Defence, t: number): string {
  const c = courseOf(i), e = ATK[i.kind as AttackKind].acts[a]; if (!e) return 'Против этой атаки не помогает'
  if (i.atk!.acts[a]) return 'Уже сделано'; if (t >= c.end) return 'Атака закончилась'
  if (a === 'restore') return c.stage.length < 3 && stageAt(c, t) < 1 ? 'Пока ничего не испорчено' : t >= c.over && !c.heal ? 'Восстанавливать нечего' : c.heal && t >= c.heal ? 'Уже восстанавливаем' : ''
  if (a === 'trace') return t >= c.over && ATK[i.kind as AttackKind].acts.trace!.ends ? 'Атака уже отбита' : ''
  return t >= c.over ? 'Атака уже отбита' : ''
}

/** An own attack lasts as long as its strength allows. */
export const lasting = (a: Atk, pow: number): Atk => { a.d[3] = Math.round(a.d[3] * [1, 1.7, 2.6][pow - 1]); return a }
/** What the defenders do against an attack of the player, and when: they have to notice it first. `heat`: how eagerly the player is looked for. */
export function guardPlan(kind: AttackKind, d: Atk['d'], r: number, hide: number, heat: number): Own['plan'] {
  const x = ATK[kind].acts, u = (k: string, a: number, b: number) => (a + (b - a) * hash01(`${r.toFixed(6)}g${k}`)) * MIN * (1 - 0.35 * heat), seen = Math.max(4 * MIN, (d[0] + d[1] * 0.6) * [1.6, 2.2, 2.9][hide] * (1 - 0.4 * heat)), out: Own['plan'] = []
  if (x.shield) out.push(['shield', seen + u('a', 8, 25)]); if (x.passwords) out.push(['passwords', seen + u('b', 25, 70)]); const end = seen + u('c', 45, 160) + (hide === 2 ? 20 * MIN : 0); out.push([x.restore && ATK[kind].rec[1] ? 'restore' : x.repel ? 'repel' : 'isolate', end])
  if (hash01(`${r}tr`) < 0.45 + 0.35 * heat - 0.15 * hide) out.push(['trace', seen + u('d', 20, 100)]); return out.map(([a, t]) => [a, Math.round(t)] as Own['plan'][number]).sort((a, b) => a[1] - b[1])
}
