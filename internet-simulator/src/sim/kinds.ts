import type { IncidentKind, NodeType } from './types'

export type Crew = 'crew' | 'ship' | 'remote' | 'sat'
export interface Method { id: string; name: string; hint: string; dur: number /* moves the time inside the realistic range */; trust: number; wear: number; crew: Crew }
/** One stage of a repair: id, name, share of the total time. Travel and weather stages get their length from distance and season. */
export type StageDef = [id: string, name: string, share: number]
export interface KindDef {
  name: string; weight: number; targets: (NodeType | 'cable')[]; k: number /* share of the object that stops */
  hours: [number, number] /* realistic repair time, see DATA_SOURCES.md */; duty: [number, number] /* hours before the duty team starts by itself */
  bypass: [number, number] /* minutes to send traffic around */; bk: number /* share of people a bypass brings back */
  causes: string[]; stages: StageDef[]; methods: Method[]
}
const m = (id: string, name: string, hint: string, dur: number, trust: number, wear: number, crew: Crew): Method => ({ id, name, hint, dur, trust, wear, crew })
const SHIP = m('ship', 'Кабельное судно', 'Надёжный ремонт: судно поднимет кабель и сварит волокно.', 0, 0, -0.2, 'ship')
const SHIP2 = m('fast', 'Временная вставка', 'Судно справится быстрее, но кабель останется слабым местом.', -0.2, -0.3, 0.25, 'ship')
const CREW = m('crew', 'Выездная бригада', 'Обычный ремонт на месте. Работает всегда.', 0, 0, -0.1, 'crew')
const REMOTE = m('remote', 'Удалённый перезапуск', 'Быстрее, но оборудование немного изнашивается.', -0.2, -0.2, 0.12, 'remote')
const REPLACE = m('replace', 'Полная замена', 'Дольше, зато узел становится как новый.', 0.3, 0.6, -0.6, 'crew')
const ROLLBACK = m('rollback', 'Откатить версию', 'Самый безопасный способ вернуть всё как было.', -0.1, 0.1, 0, 'remote')
const PATCH = m('patch', 'Выпустить исправление', 'Чуть дольше, зато версия ПО обновится.', 0.15, 0.4, -0.05, 'remote')
const FILTER = m('filter', 'Фильтр трафика', 'Отсекает вредные запросы и пропускает людей.', 0, 0, 0, 'remote')
const MOVE = m('move', 'Перенести нагрузку', 'Соседи возьмут трафик на себя, но нагреются.', -0.15, 0, 0.05, 'remote')

const SEA: StageDef[] = [['locate', 'Ищем место обрыва', 0.04], ['load', 'Готовим судно и запасной кабель', 0.18], ['sail', 'Судно в пути', 0], ['weather', 'Ждём погоду', 0], ['lift', 'Поднимаем кабель со дна', 0.2], ['splice', 'Свариваем волокно', 0.2], ['test', 'Проверяем линию', 0.06], ['on', 'Включаем и возвращаем трафик', 0.02]]
const soft = (find: string, fix: string): StageDef[] => [['find', 'Ищем причину', 0.3], ['work', find, 0.35], ['test', fix, 0.2], ['on', 'Серверы запускаются по очереди', 0.15]]
const site = (work: string, check: string, w = 0.55): StageDef[] => [['pack', 'Собираем бригаду', 0.06], ['drive', 'Бригада в пути', 0], ['work', work, w], ['test', check, 0.14], ['on', 'Серверы запускаются по очереди', 0.1]]

/** Weights reproduce real proportions: submarine cuts are rare next to software and power trouble, but they last for weeks. */
export const KINDS: Record<IncidentKind, KindDef> = {
  anchor: { name: 'Обрыв кабеля', weight: 6, targets: ['cable'], k: 1, hours: [168, 672], duty: [4, 12], bypass: [8, 25], bk: 0.93, causes: ['Якорь порвал кабель', 'Рыболовный трал зацепил кабель', 'Судно в шторм протащило якорь по дну'], stages: SEA, methods: [SHIP, SHIP2] },
  quake: { name: 'Землетрясение', weight: 1.2, targets: ['cable'], k: 1, hours: [240, 1080], duty: [6, 18], bypass: [10, 30], bk: 0.9, causes: ['Подводное землетрясение порвало кабель', 'Оползень на дне засыпал кабель'], stages: SEA, methods: [SHIP, SHIP2] },
  dig: { name: 'Обрыв наземного кабеля', weight: 11, targets: ['land', 'ix', 'cdn', 'dc'], k: 0.6, hours: [4, 24], duty: [0.7, 2], bypass: [5, 15], bk: 0.92, causes: ['Экскаватор перебил кабель', 'Рабочие случайно перерезали волокно', 'Дерево упало на линию связи'], stages: [['pack', 'Ищем обрыв и собираем бригаду', 0.12], ['drive', 'Бригада в пути', 0], ['work', 'Раскапываем и свариваем волокно', 0.55], ['test', 'Проверяем линию', 0.12], ['on', 'Возвращаем трафик', 0.06]], methods: [CREW, REPLACE] },
  power: { name: 'Нет электричества', weight: 18, targets: ['cloud', 'dc', 'ix', 'land', 'cdn'], k: 0.9, hours: [1, 24], duty: [0.5, 1.5], bypass: [4, 12], bk: 0.94, causes: ['В городе пропал свет, а у генераторов кончилось топливо', 'Сгорела подстанция, генератор не завёлся', 'Скачок напряжения выбил защиту вместе с батареями'], stages: site('Восстанавливаем питание', 'Проверяем щиты и батареи'), methods: [CREW, REMOTE, REPLACE] },
  heat: { name: 'Перегрев', weight: 12, targets: ['cloud', 'dc', 'cdn', 'ix'], k: 0.5, hours: [2, 24], duty: [0.5, 1.5], bypass: [4, 12], bk: 0.95, causes: ['Сломался кондиционер', 'Насос охлаждения остановился', 'Жара на улице, охлаждение не справилось'], stages: site('Чиним охлаждение', 'Ждём, пока залы остынут', 0.42), methods: [CREW, MOVE, REPLACE] },
  fire: { name: 'Пожар', weight: 0.4, targets: ['cloud', 'dc'], k: 0.95, hours: [168, 2160], duty: [0.3, 1], bypass: [15, 45], bk: 0.88, causes: ['Загорелся блок батарей', 'Короткое замыкание в серверном зале'], stages: [['pack', 'Тушим огонь', 0.01], ['work', 'Осматриваем и чистим залы', 0.3], ['build', 'Ставим новые стойки и проводку', 0.45], ['test', 'Проверяем питание и пожарную защиту', 0.12], ['on', 'Серверы запускаются по очереди', 0.12]], methods: [CREW, REPLACE] },
  flood: { name: 'Наводнение', weight: 0.9, targets: ['land', 'dc', 'ix', 'cdn'], k: 0.8, hours: [72, 1080], duty: [0.5, 2], bypass: [10, 35], bk: 0.88, causes: ['Ливень затопил подвал', 'Прорвало трубу в машинном зале', 'Паводок залил кабельный колодец'], stages: [['pack', 'Откачиваем воду', 0.08], ['work', 'Сушим залы и оборудование', 0.4], ['build', 'Меняем испорченное оборудование', 0.3], ['test', 'Проверяем проводку', 0.12], ['on', 'Серверы запускаются по очереди', 0.1]], methods: [CREW, REPLACE] },
  bgp: { name: 'Ошибка маршрутов', weight: 9, targets: ['net'], k: 0.45, hours: [0.5, 8], duty: [0.3, 0.9], bypass: [3, 10], bk: 0.9, causes: ['Инженер опечатался, и данные пошли не туда', 'Оператор случайно отправил чужой трафик к себе'], stages: soft('Правим маршруты', 'Проверяем, куда идут данные'), methods: [ROLLBACK, FILTER, PATCH] },
  dns: { name: 'Сбой DNS', weight: 8, targets: ['dns', 'cloud'], k: 0.5, hours: [0.5, 8], duty: [0.3, 0.9], bypass: [3, 10], bk: 0.93, causes: ['Адресная книга интернета перестала отвечать', 'Сервер имён выдаёт пустые ответы'], stages: soft('Поднимаем запасной сервер имён', 'Ждём, пока адреса разойдутся по миру'), methods: [REMOTE, ROLLBACK, PATCH] },
  cert: { name: 'Истёк сертификат', weight: 8, targets: ['cloud', 'cdn', 'dc'], k: 0.4, hours: [0.5, 4], duty: [0.3, 0.9], bypass: [4, 12], bk: 0.9, causes: ['Забыли продлить сертификат безопасности', 'Автопродление сертификата не сработало'], stages: soft('Выпускаем новый сертификат', 'Раскладываем его по серверам'), methods: [PATCH, ROLLBACK] },
  update: { name: 'Неудачное обновление', weight: 14, targets: ['cloud', 'dc', 'cdn', 'ix'], k: 0.6, hours: [0.5, 6], duty: [0.3, 0.9], bypass: [4, 12], bk: 0.94, causes: ['Свежее обновление сломало серверы', 'Новая версия программы зависает'], stages: soft('Возвращаем рабочую версию', 'Проверяем первые серверы'), methods: [ROLLBACK, PATCH, REMOTE] },
  ddos: { name: 'Атака ботов', weight: 13, targets: ['cloud', 'cdn', 'ix', 'dns'], k: 0.55, hours: [0.25, 24], duty: [0.2, 0.6], bypass: [3, 9], bk: 0.88, causes: ['Миллионы заражённых камер шлют мусорные запросы', 'Боты заваливают узел запросами'], stages: [['find', 'Изучаем атаку', 0.15], ['work', 'Отсеиваем ботов', 0.6], ['test', 'Ждём, пока атака выдохнется', 0.15], ['on', 'Пускаем людей обратно', 0.1]], methods: [FILTER, MOVE] },
  disk: { name: 'Отказ дисков', weight: 12, targets: ['cloud', 'dc'], k: 0.35, hours: [1, 6], duty: [0.4, 1.2], bypass: [4, 12], bk: 0.95, causes: ['Посыпалась партия дисков', 'Хранилище потеряло часть дисков'], stages: site('Меняем диски', 'Восстанавливаем копии данных', 0.45), methods: [CREW, REPLACE, MOVE] },
  viral: { name: 'Перегрузка', weight: 9, targets: ['cdn', 'ix', 'cloud'], k: 0.4, hours: [0.5, 10], duty: [0.3, 0.8], bypass: [4, 12], bk: 0.85, causes: ['Все разом смотрят ролик про танцующего кота', 'Прямой эфир собрал рекордную толпу', 'Новая игра вышла, и все качают её сразу'], stages: [['find', 'Ищем свободные серверы', 0.2], ['work', 'Подключаем запасные серверы', 0.35], ['test', 'Очередь рассасывается', 0.3], ['on', 'Всё возвращается к норме', 0.15]], methods: [MOVE, FILTER] },
  overload: { name: 'Перегрузка', weight: 0, targets: ['cable', 'cloud', 'dc', 'ix'], k: 0.45, hours: [0.5, 6], duty: [0.3, 0.8], bypass: [4, 12], bk: 0.85, causes: ['Сюда хлынул трафик соседей'], stages: [['find', 'Ищем свободные пути', 0.25], ['work', 'Уводим лишний трафик', 0.4], ['test', 'Следим за нагрузкой', 0.2], ['on', 'Нагрузка приходит в норму', 0.15]], methods: [MOVE, FILTER] },
  off: { name: 'Выключено вручную', weight: 0, targets: [], k: 1, hours: [0.1, 2], duty: [1, 1], bypass: [5, 5], bk: 0.9, causes: ['Вы выключили этот объект'], stages: [['on', 'Включаем питание', 1]], methods: [REMOTE] },
}
export const LONG: IncidentKind[] = ['anchor', 'quake', 'fire', 'flood']
export const EMOJI: Record<IncidentKind, string> = { anchor: '⚓', quake: '🌋', dig: '🚜', power: '⚡', heat: '🌡️', fire: '🔥', flood: '🌊', bgp: '🧭', dns: '📒', cert: '🔒', update: '🧩', ddos: '🤖', disk: '💾', viral: '🎬', overload: '📈', off: '⏻' }
