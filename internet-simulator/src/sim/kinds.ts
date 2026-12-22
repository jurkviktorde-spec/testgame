import type { IncidentKind, NodeType } from './types'

export interface Method { id: string; name: string; hint: string; dur: number; trust: number; wear: number; crew: 'crew' | 'ship' | 'remote' | 'sat' }
export interface KindDef {
  name: string; weight: number; targets: (NodeType | 'cable')[]; k: number /* share of the object that stops */; fix: number; auto: number
  causes: string[]; steps: [string, string, string]; methods: Method[]; big?: boolean
}
const m = (id: string, name: string, hint: string, dur: number, trust: number, wear: number, crew: Method['crew']): Method => ({ id, name, hint, dur, trust, wear, crew })
const SHIP = m('ship', 'Кабельное судно', 'Надёжный ремонт: судно поднимет кабель и сварит волокно.', 1, 0, -0.2, 'ship')
const SAT = m('sat', 'Спутниковый резерв', 'Быстро, но кабель останется слабым местом и износится.', 0.55, -0.4, 0.25, 'sat')
const CREW = m('crew', 'Выездная бригада', 'Обычный ремонт на месте. Работает всегда.', 1, 0, -0.1, 'crew')
const REMOTE = m('remote', 'Удалённая перезагрузка', 'Быстрее, но оборудование немного изнашивается.', 0.6, -0.2, 0.12, 'remote')
const REPLACE = m('replace', 'Полная замена', 'Дольше, зато узел становится как новый.', 1.7, 0.6, -0.6, 'crew')
const ROLLBACK = m('rollback', 'Откатить версию', 'Самый безопасный способ вернуть всё как было.', 0.8, 0.1, 0, 'remote')
const PATCH = m('patch', 'Выпустить исправление', 'Чуть дольше, зато версия ПО обновится.', 1.2, 0.4, -0.05, 'remote')
const FILTER = m('filter', 'Фильтр трафика', 'Отсекает вредные запросы и пропускает людей.', 1, 0, 0, 'remote')
const MOVE = m('move', 'Перенести нагрузку', 'Соседи возьмут трафик на себя, но нагреются.', 0.65, 0, 0.05, 'remote')

export const KINDS: Record<IncidentKind, KindDef> = {
  anchor: { name: 'Обрыв кабеля', weight: 24, targets: ['cable'], k: 1, fix: 22, auto: 300, big: true, causes: ['Якорь порвал кабель', 'Рыболовный трал зацепил кабель', 'Судно в шторм протащило якорь по дну'], steps: ['Сигнал в кабеле пропал', 'Судно подняло повреждённый участок', 'Волокно сварили и проверили'], methods: [SHIP, SAT] },
  quake: { name: 'Землетрясение', weight: 5, targets: ['cable'], k: 1, fix: 28, auto: 420, big: true, causes: ['Подводное землетрясение порвало кабель', 'Оползень на дне засыпал кабель'], steps: ['Датчики заметили толчок и обрыв', 'Судно нашло место разрыва', 'Проложили новый участок'], methods: [SHIP, SAT] },
  power: { name: 'Нет электричества', weight: 13, targets: ['cloud', 'dc', 'ix', 'land', 'cdn'], k: 0.9, fix: 14, auto: 220, causes: ['В городе отключили свет', 'Сгорела подстанция рядом с узлом', 'Генератор не завёлся после скачка напряжения'], steps: ['Питание пропало, батареи сели', 'Подключили запасной генератор', 'Серверы загружаются'], methods: [CREW, REMOTE, REPLACE] },
  heat: { name: 'Перегрев', weight: 10, targets: ['cloud', 'dc', 'cdn', 'ix'], k: 0.5, fix: 12, auto: 200, causes: ['Сломался кондиционер', 'Насос охлаждения остановился', 'Жара на улице, охлаждение не справилось'], steps: ['Серверы отключаются от жары', 'Холодный воздух снова пошёл', 'Температура вернулась в норму'], methods: [CREW, MOVE, REPLACE] },
  fire: { name: 'Пожар', weight: 3, targets: ['cloud', 'dc'], k: 0.95, fix: 26, auto: 420, causes: ['Загорелся блок батарей', 'Короткое замыкание в серверном зале'], steps: ['Сработала пожарная сигнализация', 'Огонь потушили', 'Поставили новые стойки'], methods: [CREW, REPLACE] },
  flood: { name: 'Наводнение', weight: 4, targets: ['land', 'dc', 'ix', 'cdn'], k: 0.8, fix: 20, auto: 360, causes: ['Ливень затопил подвал', 'Прорвало трубу в машинном зале', 'Паводок залил кабельный колодец'], steps: ['Вода добралась до оборудования', 'Насосы откачали воду', 'Оборудование просушили'], methods: [CREW, REPLACE] },
  bgp: { name: 'Ошибка маршрутов', weight: 6, targets: ['net'], k: 0.45, fix: 11, auto: 180, causes: ['Инженер опечатался, и данные пошли не туда', 'Оператор случайно отправил чужой трафик к себе'], steps: ['Данные уходят не туда', 'Нашли ошибочную запись', 'Маршруты вернулись на место'], methods: [ROLLBACK, FILTER, PATCH] },
  dns: { name: 'Сбой DNS', weight: 6, targets: ['dns', 'cloud'], k: 0.5, fix: 10, auto: 180, causes: ['Адресная книга интернета перестала отвечать', 'Сервер имён выдаёт пустые ответы'], steps: ['Сайты не открываются по имени', 'Подняли запасной сервер имён', 'Адреса снова находятся'], methods: [REMOTE, ROLLBACK, PATCH] },
  cert: { name: 'Истёк сертификат', weight: 6, targets: ['cloud', 'cdn', 'dc'], k: 0.4, fix: 8, auto: 160, causes: ['Забыли продлить сертификат безопасности', 'Автопродление сертификата не сработало'], steps: ['Браузеры ругаются на небезопасный сайт', 'Выпустили новый сертификат', 'Замочек в браузере снова зелёный'], methods: [PATCH, ROLLBACK] },
  update: { name: 'Неудачное обновление', weight: 8, targets: ['cloud', 'dc', 'cdn', 'ix'], k: 0.6, fix: 10, auto: 190, causes: ['Свежее обновление сломало серверы', 'Новая версия программы зависает'], steps: ['Серверы перезагружаются по кругу', 'Вернули прошлую версию', 'Все серверы запустились'], methods: [ROLLBACK, PATCH, REMOTE] },
  ddos: { name: 'Атака ботов', weight: 7, targets: ['cloud', 'cdn', 'ix', 'dns'], k: 0.55, fix: 13, auto: 200, causes: ['Миллионы заражённых камер шлют мусорные запросы', 'Боты заваливают узел запросами'], steps: ['Канал забит мусором', 'Боты отсеиваются', 'Настоящие люди снова проходят'], methods: [FILTER, MOVE] },
  disk: { name: 'Отказ дисков', weight: 6, targets: ['cloud', 'dc'], k: 0.35, fix: 12, auto: 210, causes: ['Посыпалась партия дисков', 'Хранилище потеряло часть дисков'], steps: ['Файлы открываются с ошибкой', 'Диски заменили', 'Копии данных восстановлены'], methods: [CREW, REPLACE, MOVE] },
  viral: { name: 'Перегрузка', weight: 6, targets: ['cdn', 'ix', 'cloud'], k: 0.4, fix: 9, auto: 150, causes: ['Все разом смотрят ролик про танцующего кота', 'Прямой эфир собрал рекордную толпу', 'Новая игра вышла, и все качают её сразу'], steps: ['Слишком много людей сразу', 'Подключили запасные серверы', 'Очередь рассосалась'], methods: [MOVE, FILTER] },
  overload: { name: 'Перегрузка', weight: 0, targets: ['cable', 'cloud', 'dc', 'ix'], k: 0.45, fix: 11, auto: 170, causes: ['Сюда хлынул трафик соседей'], steps: ['Очередь из данных растёт', 'Лишний трафик увели в сторону', 'Нагрузка снова в норме'], methods: [MOVE, FILTER] },
  off: { name: 'Выключено вручную', weight: 0, targets: [], k: 1, fix: 4, auto: 0, causes: ['Вы выключили этот объект'], steps: ['Объект выключен', 'Включаем питание', 'Объект снова в сети'], methods: [REMOTE] },
}
export const EMOJI: Record<IncidentKind, string> = { anchor: '⚓', quake: '🌋', power: '⚡', heat: '🌡️', fire: '🔥', flood: '🌊', bgp: '🧭', dns: '📒', cert: '🔒', update: '🧩', ddos: '🤖', disk: '💾', viral: '🎬', overload: '📈', off: '⏻' }
