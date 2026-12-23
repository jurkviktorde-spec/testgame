import type { Frequency, IncidentKind } from '../sim/types'
export const FREQ_NAME: Record<Frequency, string> = { off: 'Выключены', rare: 'Редко', real: 'Как в жизни', often: 'Часто', chaos: 'Хаос' }
export const FREQ_HINT: Record<Frequency, string> = { off: 'Аварии только вручную', rare: 'Примерно раз в сутки', real: 'Мелочи каждые несколько часов, крупное редко', often: 'Примерно раз в час', chaos: 'Каждые 10 минут' }
export const ATK_HINT: Record<Frequency, string> = { off: 'Только учебные, из режима «Хаос»', rare: 'Примерно раз в три дня', real: 'Одна или две в день', often: 'Каждые несколько часов', chaos: 'Каждые полчаса' }
const two = (n: number) => String(n).padStart(2, '0'), MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
export const clock = (t: number) => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}` }
export const clockSec = (t: number) => `${clock(t)}:${two(new Date(t).getSeconds())}`
export const dayText = (t: number) => { const d = new Date(t); return `${d.getDate()} ${MON[d.getMonth()]}` }
export const dateText = (t: number) => `${dayText(t)} ${new Date(t).getFullYear()}`
export const whenText = (t: number, now: number) => (dayText(t) === dayText(now) ? clock(t) : `${dayText(t)}, ${clock(t)}`)
/** Simple words for the chaos screen. */
export const CHAOS: [IncidentKind, string, string][] = [
  ['anchor', 'Якорь рвёт кабель', 'Обрыв на дне моря, чинить неделями'], ['quake', 'Землетрясение', 'Рвёт кабели на дне'], ['dig', 'Экскаватор', 'Обрыв кабеля на суше'], ['power', 'Отключить свет', 'Дата-центр без электричества'], ['heat', 'Перегрев', 'Сломать охлаждение'], ['fire', 'Пожар', 'Залы выгорают, ремонт долгий'], ['flood', 'Наводнение', 'Вода в машинном зале'], ['bgp', 'Ошибка маршрутов', 'Данные идут не туда'],
  ['dns', 'Сбой DNS', 'Сайты есть, но их не найти'], ['cert', 'Истёк сертификат', 'Сайты пугают предупреждением'], ['update', 'Плохое обновление', 'Серверы зависают'], ['disk', 'Отказ дисков', 'Часть данных недоступна'], ['viral', 'Вирусный ролик', 'Все смотрят одно и то же'],
]
export const LAYERS: [string, string, string][] = [['none', 'Обычный вид', 'Ночь, день и огни городов'], ['load', 'Нагрузка', 'Чем ярче, тем сильнее загружено'], ['users', 'Люди в сети', 'Где сейчас больше всего людей онлайн'], ['latency', 'Задержка', 'Где интернет отвечает медленнее'], ['outages', 'Сбои', 'Где люди без связи'], ['uptime', 'Uptime', 'Что ломалось чаще всего']]
