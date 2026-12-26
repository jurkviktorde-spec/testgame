import type { Sim } from './sim'
export interface Achievement { id: string; name: string; text: string; icon: string; check: (s: Sim) => boolean }
const st = (s: Sim) => s.s.stats, DAY = 86400000
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', name: 'Первая искра', text: 'Почините первый сбой', icon: 'wrench', check: s => st(s).fixed >= 1 },
  { id: 'fix10', name: 'Набил руку', text: 'Почините 10 сбоев', icon: 'hammer', check: s => st(s).fixed >= 10 },
  { id: 'fix50', name: 'Главный по проводам', text: 'Почините 50 сбоев', icon: 'cable', check: s => st(s).fixed >= 50 },
  { id: 'fix200', name: 'Опора планеты', text: 'Почините 200 сбоев', icon: 'globe', check: s => st(s).fixed >= 200 },
  { id: 'stars10', name: 'Звёздная бригада', text: 'Получите 10 ремонтов на три звезды', icon: 'star', check: s => st(s).stars3 >= 10 },
  { id: 'stars50', name: 'Созвездие', text: 'Получите 50 ремонтов на три звезды', icon: 'sparkles', check: s => st(s).stars3 >= 50 },
  { id: 'million', name: 'Миллион спасибо', text: 'Верните связь миллиону человек', icon: 'heart', check: s => st(s).regained >= 1e6 },
  { id: 'billion', name: 'Миллиард спасибо', text: 'Верните связь миллиарду человек', icon: 'hearts', check: s => st(s).regained >= 1e9 },
  { id: 'hero100', name: 'Один за всех', text: 'Почините сбой, который задел больше 50 млн человек', icon: 'shield', check: s => s.s.history.some(h => h.byPlayer && h.people > 50e6) },
  { id: 'calm1', name: 'Тихий день', text: 'Проживите сутки без новых сбоев', icon: 'moon', check: s => Math.max(st(s).bestGap, s.s.time - st(s).lastBad) >= DAY },
  { id: 'calm7', name: 'Тихая неделя', text: 'Проживите неделю без новых сбоев', icon: 'calendar', check: s => Math.max(st(s).bestGap, s.s.time - st(s).lastBad) >= 7 * DAY },
  { id: 'month', name: 'Месяц на посту', text: 'Управляйте сетью 30 дней', icon: 'clock', check: s => s.s.time - st(s).since >= 30 * DAY },
  { id: 'year', name: 'Год на посту', text: 'Управляйте сетью 365 дней', icon: 'trophy', check: s => s.s.time - st(s).since >= 365 * DAY },
  { id: 'trust95', name: 'Народная любовь', text: 'Поднимите доверие до 95', icon: 'smile', check: s => s.s.trust >= 95 },
  { id: 'build1', name: 'Первый кирпич', text: 'Постройте что угодно', icon: 'building', check: s => st(s).built >= 1 },
  { id: 'build10', name: 'Архитектор сети', text: 'Постройте 10 объектов', icon: 'map', check: s => st(s).built >= 10 },
  { id: 'cable', name: 'Морской волк', text: 'Проложите кабель длиннее 5 000 км', icon: 'anchor', check: s => s.s.custom.cables.some(c => c.km > 5000) },
  { id: 'polar', name: 'Интернет для пингвинов', text: 'Постройте дата-центр южнее 50° ю. ш. или севернее 70° с. ш.', icon: 'snowflake', check: s => s.s.custom.nodes.some(n => n.lat < -50 || n.lat > 70) },
  { id: 'space', name: 'Космическая связь', text: 'Запустите 3 группы спутников', icon: 'satellite', check: s => s.s.custom.sats.length >= 3 },
  { id: 'kinds', name: 'Мастер на все руки', text: 'Встретьте 10 разных видов сбоев', icon: 'puzzle', check: s => Object.keys(st(s).byKind).length >= 10 },
  { id: 'chaos', name: 'Укротитель хаоса', text: 'Почините всё, когда одновременно шло 5 сбоев', icon: 'zap', check: s => !s.s.incidents.length && chain(s) >= 5 },
  { id: 'away', name: 'На связи из кармана', text: 'Почините сбой кнопкой в уведомлении', icon: 'bell', check: s => s.s.history.some(h => h.bg && h.byPlayer) },
  { id: 'auto', name: 'Пусть работает само', text: 'Включите правило автоматизации, которое сработает', icon: 'bot', check: s => s.s.rules.some(r => r.on && r.hits > 0) },
  { id: 'switch', name: 'Рубильник', text: 'Выключите что-нибудь вручную и включите обратно', icon: 'power', check: s => s.s.journal.some(e => e.m && e.b) },
  { id: 'sneeze', name: 'Мировой чих', text: 'Ваш вирус заразил миллион устройств', icon: 'bug', check: s => own(s).some(v => v.cum >= 1e6) },
  { id: 'plague', name: 'Больше, чем в истории', text: 'Ваш вирус заразил больше 50 млн устройств', icon: 'skull', check: s => own(s).some(v => v.cum >= 50e6) },
  { id: 'ghost', name: 'Невидимка', text: 'Ваш вирус заразил 100 тысяч устройств раньше, чем его нашли', icon: 'ghost', check: s => own(s).some(v => v.cum >= 1e5 && !(v.found && v.found <= s.s.time)) },
  { id: 'doctor', name: 'Мировой доктор', text: 'Помогите победить чужой вирус', icon: 'heart', check: s => all(s).some(v => v.by >= 0 && v.end && Object.keys(v.help).length > 0) },
  { id: 'costly', name: 'Дорогой день', text: 'Ущерб людям дошёл до миллиарда долларов', icon: 'coins', check: s => (s.s.lab?.usd ?? 0) >= 1e9 },
]
const all = (s: Sim) => [...(s.s.lab?.list ?? []), ...(s.s.lab?.past ?? [])], own = (s: Sim) => all(s).filter(v => v.by < 0)
/** The largest number of incidents that were active at the same moment among recent ones. */
function chain(s: Sim) { const h = s.s.history.slice(-14); let best = 0; for (const x of h) best = Math.max(best, h.filter(y => y.at <= x.at && y.end > x.at && y.byPlayer).length); return best }
