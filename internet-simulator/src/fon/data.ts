import raw from '../data/phones.json'
import world from '../data/world.json'
import { hash01 } from '../sim/rng'
import type { Country } from '../sim/types'
import type { BugKind, HwKind, Rg, Spec } from './types'

const D = raw as unknown as { at: string; share: Record<string, [string, number][]>; month: Record<string, string>; c: Record<string, [Rg, number]> }
export const LIST = (world as unknown as { countries: Country[] }).countries, BY = new Map(LIST.map(c => [c.cc, c])), nameOf = (cc: string) => BY.get(cc)?.name ?? cc
export const RG: Record<Rg, string> = { eu: 'Европа', cis: 'СНГ и соседи', me: 'Ближний Восток', af: 'Африка', sa: 'Южная Азия', sea: 'Юго-Восточная Азия', ea: 'Восточная Азия', oc: 'Океания', na: 'США и Канада', la: 'Латинская Америка' }
export const RGS = Object.keys(RG) as Rg[]
export const rgOf = (cc: string): Rg => D.c[cc]?.[0] ?? 'eu'
export const countriesIn = (r: Rg) => LIST.filter(c => rgOf(c.cc) === r).map(c => c.cc)
/** Phones sold in the country in a year by all brands; phones in use. */
export const yearSales = (cc: string) => (D.c[cc]?.[1] ?? 0) * 1e6
export const phonesIn = (cc: string) => { const c = BY.get(cc)!; return c.pop * Math.min(0.94, (c.share / 100) * 0.93) }
/** What people pay for a phone on average, USD (estimate from the income of the country). */
export const usual = (cc: string) => { const c = BY.get(cc)!, k: Record<string, number> = { US: 790, JP: 640, CN: 440, IN: 290, KR: 640, RU: 330, DE: 620, CH: 780 }; return k[cc] ?? Math.round(95 + 480 * Math.max(0, (c.dev - 0.6) / 3) ** 1.35) }
/** Shares of the real brands, %, together 100. The first part is known, the rest goes to "others". */
const had = new Map<string, { list: [string, number][]; month: string; est: boolean }>()
export function brandsIn(cc: string): { list: [string, number][]; month: string; est: boolean } {
  const h = had.get(cc); if (h) return h
  const own = D.share[cc], c = BY.get(cc)!, l = own ?? D.share['*' + c.cont] ?? D.share['*EU'], sum = l.reduce((a, x) => a + x[1], 0), k = sum < 90 ? 90 / sum : 1
  const r = { list: [...l.map(x => [x[0], x[1] * k] as [string, number]), ['Другие', 100 - sum * k] as [string, number]], month: D.month[own ? cc : '*' + c.cont], est: !own }; had.set(cc, r); return r
}
export const DATA_AT = D.at, KNOWN = Object.keys(D.share).filter(k => k[0] !== '*')

export const PAINT: [string, string][] = [['Графит', '#3a4046'], ['Белый', '#e9ecec'], ['Мята', '#8fd0b8'], ['Синий', '#33588f'], ['Лаванда', '#b3a3d8'], ['Песок', '#d3b88c'], ['Красный', '#b8393f'], ['Лес', '#3f5e4b']]
export const CHIP = ['', 'Начальный', 'Обычный', 'Быстрый', 'Очень быстрый', 'Самый быстрый'], CAM = ['', 'Простая', 'Обычная', 'Хорошая', 'Отличная', 'Для профессионалов'], MAT = ['Пластик', 'Алюминий', 'Титан']
export const PRESET: Record<string, { n: string; x: string; sp: Spec }> = {
  low: { n: 'Простой', x: 'Недорогой, большая батарея', sp: { scr: 6.6, hz: 90, chip: 1, ram: 4, mem: 128, cam: 2, bat: 5200, chg: 25, mat: 0, ip: false, esim: false, fold: false, sup: 4 } },
  mid: { n: 'Средний', x: 'Всё в меру, продаётся лучше всех', sp: { scr: 6.6, hz: 120, chip: 3, ram: 8, mem: 256, cam: 3, bat: 5000, chg: 45, mat: 1, ip: true, esim: true, fold: false, sup: 6 } },
  top: { n: 'Флагман', x: 'Лучшая камера и скорость', sp: { scr: 6.7, hz: 120, chip: 5, ram: 12, mem: 512, cam: 5, bat: 5100, chg: 65, mat: 2, ip: true, esim: true, fold: false, sup: 7 } },
  fold: { n: 'Складной', x: 'Дорогой и редкий, о нём все говорят', sp: { scr: 7.9, hz: 120, chip: 5, ram: 12, mem: 512, cam: 4, bat: 4700, chg: 45, mat: 2, ip: true, esim: true, fold: true, sup: 7 } },
}
/** Parts and assembly, USD. Memory is dear in 2026, see DATA_SOURCES.md. */
export const costOf = (s: Spec) => Math.round(26 + (s.scr - 5.4) * 13 + { 60: 0, 90: 4, 120: 11, 144: 17 }[s.hz] + [0, 12, 26, 52, 96, 150][s.chip] + s.ram * 6.2 + s.mem * 0.125 + [0, 7, 16, 32, 62, 98][s.cam] + s.bat * 0.0021 + s.chg * 0.13 + [0, 13, 38][s.mat] + (s.ip ? 6 : 0) + (s.esim ? 2 : 0) + (s.fold ? 190 : 0) + s.sup * 2.2)
/** What buyers think such a phone is worth, USD. */
export const worthOf = (s: Spec) => costOf(s) * 1.62 + [0, 0, 12, 45, 90, 150][s.cam] + (s.chip - 1) * 22 + (s.fold ? 160 : 0) + (s.sup - 3) * 7
export const partOf = (s: Spec) => ({ cam: s.cam / 5, fast: (s.chip / 5) * 0.75 + Math.min(1, s.ram / 12) * 0.25, bat: Math.min(1.1, hoursOf(s) / 34) })
/** Hours of usual use on one charge. */
export const hoursOf = (s: Spec) => (s.bat * 0.0077) / (1 + (s.hz - 60) * 0.0018 + (s.scr - 6.1) * 0.07 + (s.chip - 3) * -0.02)

export interface Feat { id: string; n: string; x: string; g: 'power' | 'screen' | 'cam' | 'safe' | 'net' | 'money' | 'life'; o: string[]; d: number; e: { bat?: number; joy?: number; fast?: number; cam?: number; inc?: number /* USD a year from one phone */; heat?: number; safe?: number; grab?: number /* automatic updates */; old?: number }[]; min?: number /* firmware 'major' it needs */ }
/** Settings that the maker can change on the phones of its customers. e[i] belongs to o[i]. */
export const FEATS: Feat[] = [
  { id: 'auto', n: 'Обновлять ночью автоматически', x: 'Телефон сам ставит обновление, пока лежит на зарядке. Без этого многие откладывают его неделями.', g: 'safe', o: ['Нет', 'Да'], d: 1, e: [{ grab: 0.45 }, { grab: 1 }] },
  { id: 'save', n: 'Беречь батарею', x: 'Зарядка останавливается раньше 100%, батарея дольше не стареет, но хватает её на меньше.', g: 'power', o: ['До 100%', 'До 90%', 'До 80%'], d: 1, e: [{ old: 0.12 }, { bat: -0.05 }, { bat: -0.14, joy: -0.04, old: -0.08 }] },
  { id: 'back', n: 'Приложения в фоне', x: 'Строгий режим экономит заряд, но сообщения могут приходить с опозданием.', g: 'power', o: ['Свободно', 'Умно', 'Строго'], d: 1, e: [{ bat: -0.12 }, {}, { bat: 0.09, joy: -0.12 }] },
  { id: 'chg', n: 'Быстрая зарядка', x: 'Полная мощность заряжает быстрее, но сильнее греет.', g: 'power', o: ['Бережная', 'Полная'], d: 1, e: [{ joy: -0.05, old: -0.04 }, { heat: 0.05 }] },
  { id: 'hz', n: 'Плавность экрана', x: 'Частота, с которой обновляется картинка. Чем выше, тем приятнее листать и тем быстрее садится батарея.', g: 'screen', o: ['60 Гц', 'Сама решает', 'Всегда высокая'], d: 1, e: [{ bat: 0.07, fast: -0.12, joy: -0.05 }, {}, { bat: -0.1, fast: 0.05 }] },
  { id: 'aod', n: 'Часы на выключенном экране', x: 'Время и значки видны всегда.', g: 'screen', o: ['Выкл.', 'По касанию', 'Всегда'], d: 1, e: [{ bat: 0.02, joy: -0.02 }, {}, { bat: -0.06, joy: 0.04 }] },
  { id: 'dark', n: 'Тёмная тема', x: 'На таких экранах чёрный цвет почти не тратит заряд.', g: 'screen', o: ['Выкл.', 'Вечером', 'Всегда'], d: 1, e: [{ bat: -0.02 }, {}, { bat: 0.03, joy: -0.02 }] },
  { id: 'photo', n: 'Обработка фото', x: 'Программа делает снимки ярче и чётче. Сильная обработка нравится не всем.', g: 'cam', o: ['Естественно', 'Немного', 'Сильно'], d: 1, e: [{ cam: -0.03 }, { cam: 0.03 }, { cam: 0.05, joy: -0.04, bat: -0.01 }] },
  { id: 'night', n: 'Ночная съёмка', x: 'Несколько снимков складываются в один светлый.', g: 'cam', o: ['Выкл.', 'Сама'], d: 1, e: [{ cam: -0.1 }, {}] },
  { id: 'vid', n: 'Качество видео по умолчанию', x: '4K красивее, но занимает память и греет телефон.', g: 'cam', o: ['Full HD', '4K'], d: 0, e: [{}, { cam: 0.05, heat: 0.06, bat: -0.02 }] },
  { id: 'spam', n: 'Защита от мошенников в звонках', x: 'Телефон предупреждает о подозрительных номерах.', g: 'safe', o: ['Выкл.', 'Предупреждать', 'Сразу блокировать'], d: 1, e: [{ joy: -0.06 }, { joy: 0.03 }, { joy: 0.01 }] },
  { id: 'find', n: 'Найти телефон', x: 'Потерянный телефон можно увидеть на карте, даже выключенный.', g: 'safe', o: ['Выкл.', 'Вкл.'], d: 1, e: [{ joy: -0.05, bat: 0.01 }, { joy: 0.02 }] },
  { id: 'apps', n: 'Приложения не из магазина', x: 'Свобода для одних, риск вирусов для других.', g: 'safe', o: ['Нельзя', 'С предупреждением', 'Можно'], d: 1, e: [{ joy: -0.04, safe: 0.06 }, {}, { safe: -0.12 }] },
  { id: 'wake', n: 'Сигналы о катастрофах', x: 'Предупреждения властей о бурях и землетрясениях звучат даже в тихом режиме.', g: 'safe', o: ['Выкл.', 'Вкл.'], d: 1, e: [{ joy: -0.03 }, { joy: 0.01 }] },
  { id: 'g5', n: 'Сеть 5G', x: 'Быстрее скачивает, но садит батарею там, где сигнал слабый.', g: 'net', o: ['Только 4G', 'Когда нужно', 'Всегда 5G'], d: 1, e: [{ bat: 0.05, fast: -0.06, joy: -0.04 }, {}, { bat: -0.06, fast: 0.02 }] },
  { id: 'vowifi', n: 'Звонки через Wi‑Fi', x: 'Звонить можно там, где не ловит вышка.', g: 'net', o: ['Выкл.', 'Вкл.'], d: 1, e: [{ joy: -0.04 }, { joy: 0.02 }] },
  { id: 'sos', n: 'SOS через спутник', x: 'Позвать на помощь без сети. Работает на моделях от 500 $.', g: 'net', o: ['Выкл.', 'Вкл.'], d: 0, e: [{}, { joy: 0.05, inc: -0.7 }], min: 2 },
  { id: 'ad', n: 'Реклама в системе', x: 'Приносит деньги и сильно раздражает людей.', g: 'money', o: ['Нет', 'Немного', 'Много'], d: 0, e: [{}, { inc: 1.1, joy: -0.16 }, { inc: 3.4, joy: -0.46, fast: -0.04, bat: -0.02 }] },
  { id: 'junk', n: 'Чужие приложения в комплекте', x: 'За каждое платят, но людям приходится их удалять.', g: 'money', o: ['Нет', 'Несколько', 'Полный набор'], d: 0, e: [{ joy: 0.03 }, { inc: 0.8, joy: -0.07 }, { inc: 2, joy: -0.22, fast: -0.03 }] },
  { id: 'data', n: 'Сбор статистики', x: 'Помогает раньше находить ошибки. Полный сбор многим не нравится.', g: 'money', o: ['Не собирать', 'Только сбои', 'Полный'], d: 1, e: [{ joy: 0.03 }, {}, { inc: 0.9, joy: -0.1 }] },
  { id: 'cloud', n: 'Бесплатное облако', x: 'Место для фото и копии телефона. Серверы оплачиваете вы.', g: 'life', o: ['5 ГБ', '15 ГБ', '50 ГБ'], d: 1, e: [{ joy: -0.05, inc: 0.6 }, {}, { joy: 0.09, inc: -1.4 }] },
  { id: 'ai', n: 'Умный помощник', x: 'Переводит, пересказывает и отвечает. На телефоне медленнее, зато данные не уходят.', g: 'life', o: ['Выкл.', 'На телефоне', 'Через облако'], d: 1, e: [{ joy: -0.03, bat: 0.02 }, {}, { joy: 0.05, inc: -0.9 }], min: 2 },
  { id: 'kids', n: 'Детский режим', x: 'Родители ставят время и выбирают приложения.', g: 'life', o: ['Выкл.', 'Вкл.'], d: 1, e: [{ joy: -0.03 }, { joy: 0.02 }] },
  { id: 'big', n: 'Простой режим', x: 'Крупные кнопки и текст, удобно пожилым.', g: 'life', o: ['Спрятан', 'Предлагать'], d: 1, e: [{ joy: -0.02 }, { joy: 0.02 }] },
]
export const FEAT = new Map(FEATS.map(f => [f.id, f])), FGROUP: Record<Feat['g'], string> = { power: 'Батарея', screen: 'Экран', cam: 'Камера', safe: 'Безопасность', net: 'Связь', life: 'Удобства', money: 'Заработок' }

/** New things that a feature update can bring. */
export const ADDS: { id: string; n: string; x: string; mb: number; joy: number; cam?: number; bat?: number; fast?: number }[] = [
  { id: 'look', n: 'Новый вид системы', x: 'Другие значки, плавные движения', mb: 420, joy: 5 }, { id: 'cam', n: 'Улучшенная камера', x: 'Чётче ночью и при движении', mb: 260, joy: 4, cam: 0.06 }, { id: 'bat', n: 'Экономия заряда', x: 'Батареи хватает дольше', mb: 90, joy: 4, bat: 0.05 }, { id: 'speed', n: 'Ускорение системы', x: 'Приложения открываются быстрее', mb: 180, joy: 4, fast: 0.05 },
  { id: 'trans', n: 'Перевод звонков', x: 'Собеседник слышит свой язык', mb: 640, joy: 3 }, { id: 'edit', n: 'Умное редактирование фото', x: 'Убирает лишнее одним касанием', mb: 380, joy: 3 }, { id: 'lock', n: 'Свой экран блокировки', x: 'Часы, виджеты и фото на выбор', mb: 120, joy: 3 }, { id: 'share', n: 'Быстрая передача файлов', x: 'Между телефонами и компьютером', mb: 70, joy: 2 },
  { id: 'health', n: 'Здоровье и сон', x: 'Шаги, пульс с часов, спокойный вечер', mb: 150, joy: 2 }, { id: 'desk', n: 'Режим компьютера', x: 'Телефон работает с монитором', mb: 340, joy: 2 }, { id: 'pass', n: 'Вход без паролей', x: 'Отпечаток вместо пароля', mb: 60, joy: 2 }, { id: 'emoji', n: 'Новые смайлы', x: 'Маленькая радость для переписки', mb: 25, joy: 2 },
]
export const BUGS: Record<BugKind, { n: string; x: string; sev: 1 | 2 | 3; part: 'bat' | 'cam' | 'fast' | 'rel'; w: number; bat?: number; cam?: number; fast?: number }> = {
  drain: { n: 'Быстро садится батарея', x: 'Одна из служб не засыпает и всю ночь ест заряд', sev: 2, part: 'bat', w: 16, bat: -0.38 }, heat: { n: 'Телефон греется', x: 'Процессор работает на полную даже в кармане', sev: 2, part: 'bat', w: 12, bat: -0.16, fast: -0.12 }, wifi: { n: 'Отваливается Wi‑Fi', x: 'Связь с домашней сетью рвётся каждые несколько минут', sev: 2, part: 'rel', w: 14 },
  cam: { n: 'Камера зависает', x: 'Чёрный экран вместо снимка', sev: 2, part: 'cam', w: 12, cam: -0.4 }, calls: { n: 'Не слышно собеседника', x: 'Звук пропадает в начале разговора', sev: 2, part: 'rel', w: 10 }, alarm: { n: 'Не звонит будильник', x: 'Будильник молчит, если телефон на зарядке', sev: 2, part: 'rel', w: 7 },
  lag: { n: 'Всё тормозит', x: 'Система пересчитывает фотографии и не может остановиться', sev: 1, part: 'fast', w: 16, fast: -0.3 }, touch: { n: 'Экран не слышит касаний', x: 'Нижняя часть экрана иногда не отвечает', sev: 2, part: 'fast', w: 8, fast: -0.2 }, bank: { n: 'Не открываются банки', x: 'Банковские приложения считают телефон взломанным', sev: 2, part: 'rel', w: 8 },
  boot: { n: 'Телефоны не включаются', x: 'После установки телефон без конца перезагружается', sev: 3, part: 'rel', w: 5 },
}
export const HW: Record<HwKind, { n: string; x: string }> = { swell: { n: 'Батареи вздуваются', x: 'В одной партии бракованные батареи, крышка отходит от корпуса' }, screen: { n: 'Зелёная полоса на экране', x: 'У части телефонов отходит шлейф экрана' }, cam: { n: 'Запотевает камера', x: 'Под стекло камеры попадает влага' }, port: { n: 'Расшатывается разъём', x: 'Провод зарядки перестаёт держаться' } }
export const FIRST = 'Анна Мария Лена Мила Эмма София Ханна Аиша Юки Лин Приya Лаура Ева Нина Сара Том Макс Лео Али Омар Диего Кенджи Арьюн Лукас Ян Иво Пётр Марк Нуно Чиди Ким Тао'.replace('Приya', 'Прия').split(' ')
export const whoIs = (n: number) => `${FIRST[Math.floor(hash01('n' + n) * FIRST.length)]} ${'АБВГДЕЖЗИКЛМНОПРСТ'[Math.floor(hash01('m' + n) * 18)]}.`
export const RIVALS = ['Samsung', 'Apple', 'Xiaomi', 'OPPO', 'vivo', 'Honor', 'Motorola', 'Huawei', 'realme', 'Tecno', 'Infinix', 'Google', 'itel', 'Sony', 'OnePlus', 'TCL', 'Другие']
