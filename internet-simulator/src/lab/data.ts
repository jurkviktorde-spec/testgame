import econ from '../data/econ.json'
import world from '../data/world.json'
import type { AttackKind, Country } from '../sim/types'
import type { Act, Build, Form, Rg, Sec, Trick, Way } from './types'

type Econ = [gdp: number /* billion $ */, air: number /* million passengers a year */, town: number /* % */, srv: number /* thousand */, acc: number /* % of adults with an account */, beds: number]
export const LAND = (world as unknown as { countries: Country[] }).countries, E = (econ as unknown as { c: Record<string, Econ> }).c, GUESSED = new Set((econ as { est: string[] }).est)
export const IX = new Map(LAND.map((c, i) => [c.cc, i])), nameOf = (cc: string) => LAND[IX.get(cc) ?? -1]?.name ?? cc
// ---------------------------------------------------------------- parts of the world
export const RG: Record<Rg, string> = { eu: 'Европа', cis: 'Восточная Европа и Средняя Азия', na: 'США и Канада', la: 'Латинская Америка', me: 'Ближний Восток', af: 'Африка', sa: 'Южная Азия', sea: 'Юго-Восточная Азия', ea: 'Восточная Азия', oc: 'Австралия и Океания' }
export const RGS = Object.keys(RG) as Rg[]
const PART: Partial<Record<Rg, string>> = { cis: 'RU UA BY KZ UZ KG TJ TM AM AZ GE MD MN', me: 'TR SA AE QA KW BH OM YE IQ IR SY LB JO IL PS CY', sa: 'IN PK BD LK NP BT MV AF', sea: 'ID VN PH TH MY SG MM KH LA BN TL', ea: 'CN JP KR KP TW HK MO', na: 'US CA GL PM BM' }
const REST: Record<string, Rg> = { EU: 'eu', AF: 'af', OC: 'oc', NA: 'la', SA: 'la', AS: 'me' }
export const REG: Rg[] = LAND.map(c => RGS.find(r => PART[r]?.split(' ').includes(c.cc)) ?? REST[c.cont]), rgOf = (cc: string) => REG[IX.get(cc)!]

// ---------------------------------------------------------------- devices
export const DEV: { n: string; s: string; x: string }[] = [
  { n: 'Телефоны', s: 'телефонов', x: 'Телефоны и планшеты' }, { n: 'Компьютеры', s: 'компьютеров', x: 'Дома и в офисах' }, { n: 'Серверы', s: 'серверов', x: 'Сайты, почта, базы данных' },
  { n: 'Умные вещи', s: 'умных вещей', x: 'Роутеры, камеры, телевизоры, чайники' }, { n: 'Терминалы и станки', s: 'терминалов', x: 'Кассы, банкоматы, табло, турникеты' },
]
/** How rich a country is, 0..1: more devices, fresher programs, better protection. */
export const RICH = LAND.map(c => Math.min(1, ((E[c.cc]?.[0] ?? 1) * 1e9) / Math.max(1, c.pop) / 45000) ** 0.55)
/** Devices of a country by kind. Estimates from the number of people online, income and secure servers (World Bank). */
export const HAVE: number[][] = LAND.map((c, i) => { const u = (c.pop * c.share) / 100, r = RICH[i]; return [u * (0.78 + 0.3 * r), u * (0.06 + 0.72 * r), Math.max(5, (E[c.cc]?.[3] ?? 1) * 1000 * 0.75), u * (0.12 + 2 * r * r), c.pop * (0.004 + 0.07 * r)].map(Math.round) })
export const ALL = [0, 1, 2, 3, 4].map(k => HAVE.reduce((a, x) => a + x[k], 0))

// ---------------------------------------------------------------- the constructor
interface FormDef { n: string; x: string; net: number; man: number /* speed of the ways that need nobody and of those that need a person */; noise: number; clean: number /* how easily it is removed */ }
export const FORM: Record<Form, FormDef> = {
  worm: { n: 'Червь', x: 'Ползёт по сети сам, людям ничего нажимать не нужно. Быстрый и заметный', net: 1.4, man: 0.85, noise: 1.3, clean: 1 },
  trojan: { n: 'Троян', x: 'Притворяется полезной программой. Люди ставят его своими руками', net: 0.55, man: 1.35, noise: 0.8, clean: 0.9 },
  file: { n: 'Файловый вирус', x: 'Прячется в документах и программах. Медленный, зато вычищается с трудом', net: 0.7, man: 1, noise: 0.7, clean: 0.5 },
  bot: { n: 'Ботнет', x: 'Собирает послушную армию устройств для больших атак', net: 1.2, man: 0.9, noise: 0.95, clean: 0.9 },
  ghost: { n: 'Призрак', x: 'Живёт только в памяти. Почти невидим, но пропадает, если устройство перезапустить', net: 1, man: 1, noise: 0.45, clean: 1.9 },
}
interface WayDef { n: string; x: string; rate: number /* new infected an hour for one infected at the start */; src: number /* infected an hour without any help, share of those who can be reached */; far: number /* share of contacts abroad */; man: boolean; open: number /* share of devices that can be reached */; aff: number[]; noise: number; shut: number[] /* days until the way is closed after the repair, by device */; off?: true /* works without the internet */ }
const NEVER = [1e5, 1e5, 1e5, 1e5, 1e5]
export const WAY: Record<Way, WayDef> = {
  mail: { n: 'Письма', x: 'Письмо от «коллеги». Лучше всего идёт в рабочие часы', rate: 0.4, src: 0, far: 0.18, man: true, open: 0.03, aff: [0.3, 1, 0.12, 0, 0.25], noise: 0.9, shut: NEVER },
  chat: { n: 'Мессенджеры', x: 'Сообщение от «друга». Быстрее всего вечером', rate: 0.45, src: 0, far: 0.12, man: true, open: 0.034, aff: [1, 0.35, 0, 0, 0], noise: 0.8, shut: NEVER },
  site: { n: 'Поддельные сайты', x: 'Ровный приток, пока сайты не закроют', rate: 0.05, src: 0.006, far: 0.3, man: true, open: 0.02, aff: [0.7, 1, 0, 0, 0.1], noise: 0.5, shut: [0.6, 0.6, 0.6, 0.6, 0.6] },
  ads: { n: 'Реклама', x: 'Заражённые баннеры. Быстрый старт, быстрый конец', rate: 0, src: 0.02, far: 0.5, man: true, open: 0.012, aff: [0.9, 0.8, 0, 0.1, 0], noise: 0.7, shut: [0.25, 0.25, 0.25, 0.25, 0.25] },
  store: { n: 'Магазин приложений', x: 'Игра с сюрпризом. Долго никто не замечает', rate: 0.02, src: 0.007, far: 0.6, man: true, open: 0.013, aff: [1, 0, 0, 0.15, 0], noise: 0.3, shut: [0.4, 1, 1, 1, 1] },
  upd: { n: 'Подмена обновления', x: 'Люди сами ставят «обновление». Сразу много рабочих компьютеров и серверов', rate: 0, src: 0.09, far: 0.6, man: false, open: 0.011, aff: [0.05, 1, 1, 0.1, 0.9], noise: 0.35, shut: [0.3, 0.3, 0.3, 0.3, 0.3] },
  usb: { n: 'Флешки', x: 'Медленно, зато проходит даже там, где нет интернета', rate: 0.05, src: 0, far: 0.02, man: true, open: 0.03, aff: [0, 1, 0.1, 0, 0.7], noise: 0.15, shut: NEVER, off: true },
  hole: { n: 'Дыра в программах', x: 'Самый быстрый путь: устройства заражают друг друга за минуты. Закрывается обновлением', rate: 2.3, src: 0, far: 0.8, man: false, open: 0.05, aff: [0.04, 0.75, 1, 0.3, 0.55], noise: 1.7, shut: [6, 3, 4, 40, 12] },
  pass: { n: 'Заводские пароли', x: 'Камеры и роутеры, где пароль так и не сменили', rate: 0.85, src: 0, far: 0.75, man: false, open: 0.07, aff: [0, 0.06, 0.25, 1, 0.4], noise: 0.7, shut: [20, 10, 8, 60, 25] },
  near: { n: 'Устройства рядом', x: 'По Wi‑Fi и Bluetooth. Лучше всего в больших городах', rate: 0.22, src: 0, far: 0, man: false, open: 0.05, aff: [1, 0.45, 0, 0.8, 0.2], noise: 0.35, shut: [25, 15, 15, 80, 40], off: true },
}
interface ActDef { n: string; x: string; noise: number; out: number[] /* share of infected devices that stop working */; fix: number /* days to bring such a device back */; usd: number[] /* one-time damage of a device, $ */; day: number /* damage of an infected device a day, $ */; loot: number /* $ a day from a device */; recs: number /* stolen records a day from a device */; blow?: 'ransom' | 'wiper' | 'theft' | 'hack' }
const NO = [0, 0, 0, 0, 0]
export const ACT: Record<Act, ActDef> = {
  prank: { n: 'Шутит', x: 'Котики вместо рабочего стола. Вреда почти нет, но заметят сразу', noise: 1.6, out: NO, fix: 0, usd: [0.5, 2, 10, 0.2, 4], day: 0.01, loot: 0, recs: 0 },
  ads: { n: 'Показывает рекламу', x: 'Окна всплывают сами. Злит людей, приносит немного денег', noise: 0.5, out: NO, fix: 0, usd: [0.5, 2, 5, 0.2, 2], day: 0.03, loot: 0.012, recs: 0 },
  spy: { n: 'Подсматривает', x: 'Тихо собирает записи: переписку, фото, места', noise: 0.12, out: NO, fix: 0, usd: [1, 8, 90, 0.5, 10], day: 0.02, loot: 0.004, recs: 3, blow: 'theft' },
  steal: { n: 'Крадёт пароли', x: 'Чужие входы в почту и соцсети', noise: 0.25, out: NO, fix: 0, usd: [4, 14, 160, 1, 12], day: 0.05, loot: 0.02, recs: 1.2, blow: 'theft' },
  bank: { n: 'Ворует деньги', x: 'Подменяет страницу банка. Большая добыча и большой переполох', noise: 0.7, out: NO, fix: 0, usd: [3, 9, 40, 0, 40], day: 0.55, loot: 0.4, recs: 0.3 },
  mine: { n: 'Добывает монеты', x: 'Устройства греются и тормозят, счета за свет растут', noise: 0.45, out: NO, fix: 0, usd: [0.5, 2, 20, 0.2, 2], day: 0.13, loot: 0.05, recs: 0 },
  army: { n: 'Служит армией', x: 'Заражённые устройства усиливают ваши атаки', noise: 0.2, out: NO, fix: 0, usd: [0.3, 1, 15, 0.5, 2], day: 0.01, loot: 0, recs: 0 },
  jam: { n: 'Забивает сеть', x: 'Гонит пустой поток данных. Интернет вокруг тормозит', noise: 1.1, out: [0.05, 0.05, 0.1, 0.12, 0.06], fix: 0.3, usd: [0.5, 2, 30, 0.5, 5], day: 0.04, loot: 0, recs: 0 },
  lock: { n: 'Запирает файлы', x: 'Требует выкуп. Устройство не работает, пока его не восстановят', noise: 2.6, out: [0.35, 0.92, 0.85, 0.05, 0.9], fix: 4, usd: [25, 260, 5200, 5, 650], day: 0, loot: 0.9, recs: 0, blow: 'ransom' },
  wipe: { n: 'Стирает всё', x: 'Самый разрушительный. Устройство больше никого не заражает', noise: 3, out: [0.7, 1, 1, 0.45, 1], fix: 7, usd: [40, 330, 7400, 12, 820], day: 0, loot: 0, recs: 0, blow: 'wiper' },
  off: { n: 'Выключает устройства', x: 'Экран гаснет, помогает только перезапуск мастером', noise: 2.2, out: [0.8, 0.85, 0.7, 0.75, 0.85], fix: 1.2, usd: [6, 38, 700, 4, 120], day: 0, loot: 0, recs: 0, blow: 'hack' },
}
export const TRICK: Record<Trick, { n: string; x: string; hard: number /* the sample takes longer to understand */; noise: number }> = {
  morph: { n: 'Меняет облик', x: 'Антивирус узнаёт только половину копий', hard: 0.5, noise: 1.1 }, crypt: { n: 'Запутанный', x: 'Лекарство готовят почти вдвое дольше', hard: 0.9, noise: 1.05 },
  blind: { n: 'Слепит антивирус', x: 'Чистка идёт медленнее, но сам приём подозрителен', hard: 0.15, noise: 1.35 }, root: { n: 'Цепкий', x: 'Переживает сброс и переустановку', hard: 0.25, noise: 1.1 },
  spare: { n: 'Запасные центры', x: 'Отключить управление втрое труднее', hard: 0.1, noise: 1 }, sleep: { n: 'Ленивый', x: 'Ходит в сеть редко: вдвое тише, но на треть медленнее', hard: 0.1, noise: 0.5 },
}
export const HIDE = ['Не прячется', 'Немного', 'Осторожный', 'Скрытный', 'Невидимка'], HIDE_K = [1, 0.62, 0.38, 0.22, 0.12], HIDE_V = [1, 0.95, 0.87, 0.76, 0.62]
export const WAVE: { n: string; v: number }[] = [{ n: '1', v: 1 }, { n: '1000', v: 1e3 }, { n: '50 тыс.', v: 5e4 }, { n: '1 млн', v: 1e6 }]
export const WAYS = Object.keys(WAY) as Way[], ACTS = Object.keys(ACT) as Act[], TRICKS = Object.keys(TRICK) as Trick[], FORMS = Object.keys(FORM) as Form[]

const base: Build = { nm: '', col: '#D55181', sign: 0, form: 'worm', ways: ['hole'], aims: [1, 2], acts: ['prank'], tricks: [], hide: 1, fire: { k: 'after', h: 6 }, regs: [], spare: true, wave: 1, start: ['DE'] }
export const BLANK: Build = base
/** Ready recipes. All names are invented. */
export const RECIPES: { x: string; b: Build }[] = [
  { x: 'Захватывает мир за пару часов и показывает котиков', b: { ...base, nm: 'Котопад', col: '#ffb347', sign: 0, ways: ['hole', 'mail'], acts: ['prank'], hide: 0, fire: { k: 'now', h: 0 }, aims: [1, 2, 4] } },
  { x: 'Собирает армию из чайников и камер', b: { ...base, nm: 'Чайный полк', col: '#4F86E8', sign: 1, form: 'bot', ways: ['pass', 'near'], acts: ['army'], aims: [3], hide: 3, tricks: ['spare'], fire: { k: 'now', h: 0 }, start: ['CN', 'BR'] } },
  { x: 'Запирает офисы и требует выкуп', b: { ...base, nm: 'Ржавый замок', col: '#FF5C52', sign: 2, ways: ['hole', 'mail'], acts: ['lock'], aims: [1, 2, 4], hide: 2, tricks: ['crypt'], fire: { k: 'after', h: 5 }, start: ['GB', 'US'] } },
  { x: 'Тихо сидит в телефонах и всё видит', b: { ...base, nm: 'Тихая сова', col: '#a18cff', sign: 3, form: 'ghost', ways: ['store', 'chat'], acts: ['spy'], aims: [0], hide: 4, tricks: ['sleep', 'morph'], fire: { k: 'now', h: 0 }, wave: 2, start: ['IN', 'ID', 'BR'] } },
  { x: 'Охотится за деньгами на счетах', b: { ...base, nm: 'Липкий кошелёк', col: '#57d3c3', sign: 4, form: 'trojan', ways: ['mail', 'chat', 'site'], acts: ['bank', 'steal'], aims: [0, 1], hide: 2, tricks: ['morph'], fire: { k: 'after', h: 12 }, start: ['US', 'DE', 'FR'] } },
  { x: 'Приходит с обновлением и стирает всё', b: { ...base, nm: 'Белый шум', col: '#e8f1f2', sign: 5, form: 'file', ways: ['upd', 'hole'], acts: ['wipe'], aims: [1, 2, 4], hide: 3, tricks: ['blind'], fire: { k: 'after', h: 8 }, start: ['UA', 'PL', 'NL'] } },
]
/** Outbreaks of the past, for the comparison. Damage is an estimate of the press and of companies. */
export const PAST: { n: string; y: number; dev: number; usd: number; x: string }[] = [
  { n: 'ILOVEYOU', y: 2000, dev: 5e7, usd: 1e10, x: '50 млн компьютеров за 10 дней, через письма' }, { n: 'Code Red', y: 2001, dev: 359104, usd: 2.6e9, x: '359 тыс. серверов за 13 часов' }, { n: 'SQL Slammer', y: 2003, dev: 75000, usd: 1e9, x: '75 тыс. серверов за 10 минут' },
  { n: 'Conficker', y: 2008, dev: 1.5e7, usd: 9e9, x: '15 млн компьютеров' }, { n: 'WannaCry', y: 2017, dev: 3e5, usd: 4e9, x: '300 тыс. компьютеров в 150 странах, остановили через 7 часов' }, { n: 'Сбой CrowdStrike', y: 2024, dev: 8.5e6, usd: 5.4e9, x: 'Не вирус, а ошибка в обновлении: 8,5 млн компьютеров, отменены 5078 рейсов. Ущерб только крупных компаний США' },
]
export const STRANGERS = ['Пыльный кролик', 'Синяя клякса', 'Гвоздь', 'Морковный суп', 'Ночной трамвай', 'Кривой зонт', 'Старый носок', 'Мокрый ёж', 'Лишний винтик', 'Кислая груша', 'Скрипучая дверь', 'Бумажный кит', 'Вчерашний чай', 'Хитрый кактус', 'Тёмный кефир', 'Квадратное колесо']

// ---------------------------------------------------------------- what people live by
export const SECS: Sec[] = ['pay', 'bank', 'shop', 'taxi', 'air', 'rail', 'hosp', 'sos', 'fuel', 'power', 'office', 'gov']
interface SecDef { n: string; x: string; bad: string /* what happens */; share: number /* part of the economy that stops together with it */; net: number; dev: number[]; app: [id: string, w: number][]; link: [Sec, number][]; cover: number; hours: number /* reserves: how much they replace and for how long */; how: string; unit: [string, string, string]; done: string; per: (c: Country, e: Econ, rich: number) => number /* a day */; work: 0 | 1 | 2 /* 0 = round the clock, 1 = like people online, 2 = office hours */ }
const adult = 0.74
export const SEC: Record<Sec, SecDef> = {
  pay: { n: 'Оплата картами', x: 'Терминалы, оплата телефоном и покупки в интернете', bad: 'Карты не проходят, люди ищут наличные', share: 0.026, net: 0.8, dev: [0.25, 0, 0.45, 0.05, 0.85], app: [['paypal', 0.1], ['revolut', 0.03], ['wise', 0.02], ['shopify', 0.05]], link: [['bank', 0.35], ['power', 0.6]], cover: 0.2, hours: 2, how: 'Терминал спрашивает банк через интернет. Часть касс умеет принять карту без связи, но только на пару часов.', unit: ['платёж', 'платежа', 'платежей'], done: 'не прошло', per: (c, e, r) => c.pop * adult * (e[4] / 100) * (0.12 + 0.95 * r), work: 1 },
  bank: { n: 'Банки и банкоматы', x: 'Переводы, наличные, приложения банков', bad: 'Банкоматы молчат, переводы стоят', share: 0.016, net: 0.62, dev: [0.1, 0.25, 0.6, 0, 0.5], app: [['revolut', 0.03], ['wise', 0.03]], link: [['power', 0.6]], cover: 0.3, hours: 5, how: 'Банкоматы и приложения ходят в банк по сети. Отделения какое-то время работают по бумаге.', unit: ['операция', 'операции', 'операций'], done: 'не прошло', per: (c, e, r) => c.pop * adult * (e[4] / 100) * (0.08 + 0.3 * r), work: 1 },
  shop: { n: 'Магазины и кассы', x: 'Супермаркеты, аптеки, доставка из интернета', bad: 'Кассы не работают, очереди до дверей', share: 0.036, net: 0.32, dev: [0, 0.15, 0.2, 0, 0.7], app: [['amazon', 0.08], ['ebay', 0.02], ['aliexpress', 0.03], ['shopify', 0.05], ['zalando', 0.01]], link: [['pay', 0.45], ['power', 0.7]], cover: 0.25, hours: 4, how: 'Кассам нужны цены и склад из сети, а покупателям оплата картой. Без этого торгуют за наличные и медленно.', unit: ['покупка', 'покупки', 'покупок'], done: 'сорвалось', per: c => c.pop * 1.1, work: 1 },
  taxi: { n: 'Такси и доставка', x: 'Вызов машины и еды через приложение', bad: 'Машину не вызвать, заказы стоят', share: 0.009, net: 0.92, dev: [0.8, 0, 0.15, 0, 0], app: [['uber', 0.3], ['maps', 0.3]], link: [['pay', 0.2]], cover: 0.08, hours: 1, how: 'Заказ, карта и оплата живут в телефоне. Без сети остаётся махать рукой на улице.', unit: ['заказ', 'заказа', 'заказов'], done: 'сорвалось', per: (c, e, r) => c.pop * (e[2] / 100) * (0.008 + 0.045 * r), work: 1 },
  air: { n: 'Аэропорты', x: 'Регистрация, багаж, посадка, табло', bad: 'Регистрация вручную, рейсы стоят', share: 0.009, net: 0.5, dev: [0.05, 0.7, 0.5, 0.1, 0.6], app: [['booking', 0.02], ['outlook', 0.03]], link: [['power', 0.5]], cover: 0.35, hours: 3, how: 'Списки пассажиров и багаж хранятся на серверах. Несколько часов можно писать талоны от руки, потом рейсы отменяют.', unit: ['рейс', 'рейса', 'рейсов'], done: 'задержано', per: (_, e) => (e[1] * 1e6 * 1.16) / 365 / 134, work: 1 },
  rail: { n: 'Поезда и метро', x: 'Билеты, табло, движение', bad: 'Билеты не продаются, поезда идут реже', share: 0.009, net: 0.28, dev: [0.05, 0.25, 0.3, 0.25, 0.35], app: [['maps', 0.03]], link: [['pay', 0.12], ['power', 0.85]], cover: 0.5, hours: 6, how: 'Поезда могут ехать по старинке, по звонку диспетчера, но намного реже.', unit: ['поездка', 'поездки', 'поездок'], done: 'сорвалось', per: (c, e, r) => c.pop * (e[2] / 100) * (0.03 + 0.05 * r), work: 1 },
  hosp: { n: 'Больницы', x: 'Записи, анализы, снимки, рецепты', bad: 'Приём по бумаге, плановое переносят', share: 0.016, net: 0.32, dev: [0.05, 0.6, 0.45, 0.1, 0.1], app: [['outlook', 0.03]], link: [['power', 0.25]], cover: 0.6, hours: 8, how: 'Врачи переходят на бумагу и работают медленнее. Срочных принимают, плановые приёмы переносят. Со временем бумаги не хватает.', unit: ['приём', 'приёма', 'приёмов'], done: 'перенесено', per: (c, _, r) => (c.pop * (1.2 + 5.6 * r)) / 365, work: 2 },
  sos: { n: 'Экстренные вызовы', x: 'Звонки 112, скорая, пожарные', bad: 'Дозвониться труднее, помощь едет дольше', share: 0.002, net: 0.4, dev: [0.5, 0.15, 0.25, 0.1, 0], app: [], link: [['power', 0.3]], cover: 0.65, hours: 6, how: 'Звонки идут через те же сети. У служб есть рации и запасные линии, но людям труднее дозвониться.', unit: ['вызов', 'вызова', 'вызовов'], done: 'задержано', per: (c, _, r) => (c.pop * (0.15 + 0.5 * r)) / 365, work: 0 },
  fuel: { n: 'Заправки', x: 'Оплата, учёт, подвоз топлива', bad: 'Колонки не считают, хвосты машин', share: 0.01, net: 0.22, dev: [0, 0.1, 0.25, 0.1, 0.65], app: [], link: [['pay', 0.4], ['power', 0.85]], cover: 0.45, hours: 10, how: 'Колонка ждёт ответа кассы, касса ждёт банк. Топливо в баках станции кончается через день-два.', unit: ['заправка', 'заправки', 'заправок'], done: 'сорвалось', per: (c, _, r) => c.pop * (0.012 + 0.05 * r), work: 1 },
  power: { n: 'Электричество', x: 'Управление сетями и счётчики', bad: 'Местами гаснет свет', share: 0.05, net: 0.07, dev: [0, 0.05, 0.2, 0.12, 0.12], app: [], link: [], cover: 0.75, hours: 24, how: 'Станции работают и без интернета. Опасен удар по управлению: диспетчеры видят меньше и отключают районы вручную.', unit: ['человеко-час', 'человеко-часа', 'человеко-часов'], done: 'без света', per: c => c.pop * 24, work: 0 },
  office: { n: 'Работа в офисах', x: 'Почта, созвоны, документы', bad: 'Работа стоит, люди пьют чай', share: 0.076, net: 0.68, dev: [0.05, 0.85, 0.35, 0.05, 0], app: [['outlook', 0.08], ['teams', 0.07], ['gmail', 0.05], ['zoom', 0.03], ['slack', 0.02], ['drive', 0.02]], link: [['power', 0.8]], cover: 0.2, hours: 2, how: 'Файлы, почта и встречи лежат в облаках. Без сети часть дел можно закончить на бумаге, но недолго.', unit: ['рабочий час', 'рабочих часа', 'рабочих часов'], done: 'потеряно', per: (c, _, r) => c.pop * 0.45 * (0.06 + 0.42 * r) * 7.5, work: 2 },
  gov: { n: 'Госуслуги', x: 'Справки, налоги, документы', bad: 'Порталы не открываются, очереди в окна', share: 0.01, net: 0.6, dev: [0, 0.4, 0.6, 0, 0.1], app: [['outlook', 0.05]], link: [['power', 0.6]], cover: 0.4, hours: 24, how: 'Порталам нужны серверы и связь. Срочное принимают в окнах, остальное ждёт.', unit: ['обращение', 'обращения', 'обращений'], done: 'отложено', per: (c, _, r) => c.pop * (0.002 + 0.012 * r), work: 2 },
}
/** $ an hour that a whole country earns, and what a sector takes with it when it stands still. */
export const GDP_H = LAND.map(c => ((E[c.cc]?.[0] ?? 0.1) * 1e9) / 8760)
export const PER = LAND.map((c, i) => SECS.map(s => SEC[s].per(c, E[c.cc], RICH[i]) / 24))
/** Working hours: the average over a day is one. */
const OFFICE = [0.05, 0.03, 0.03, 0.03, 0.05, 0.15, 0.5, 1.4, 2.6, 2.9, 2.9, 2.7, 2.1, 2.4, 2.6, 2.4, 2, 1.2, 0.6, 0.35, 0.25, 0.2, 0.12, 0.08], LIFE = [0.3, 0.18, 0.12, 0.1, 0.14, 0.3, 0.65, 1.05, 1.3, 1.35, 1.4, 1.5, 1.6, 1.5, 1.45, 1.45, 1.5, 1.65, 1.7, 1.5, 1.2, 0.95, 0.7, 0.48]
const NORM = [OFFICE, LIFE].map(l => 24 / l.reduce((a, b) => a + b, 0))
export function busy(work: 0 | 1 | 2, hour: number, rest: boolean): number { if (!work) return 1; const l = work === 2 ? OFFICE : LIFE, i = Math.floor(hour) % 24, f = hour - Math.floor(hour); return (l[i] * (1 - f) + l[(i + 1) % 24] * f) * NORM[work === 2 ? 0 : 1] * (work === 2 && rest ? 0.25 : 1) }
/** Kinds that make sense against a service, and which services can be chosen at all. Hospitals and emergency calls are left alone on purpose. */
export const OPK: AttackKind[] = ['ddos', 'ransom', 'wiper', 'insider', 'phish'], OPS = SECS.filter(s => s !== 'hosp' && s !== 'sos')
