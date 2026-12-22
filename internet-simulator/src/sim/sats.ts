import type { NetNode } from './types'
/** Satellite constellations. Counts and subscriber numbers are rounded public figures and marked as estimates in the game. */
export interface Constellation { id: string; name: string; op: string; cc: string; lat: number; lon: number; count: number; users: number; alt: number; inc: number; planes: number; per: number; color: number; net: boolean; hint: string }
export const CONSTELLATIONS: Constellation[] = [
  { id: 'sat:starlink', name: 'Starlink', op: 'SpaceX', cc: 'US', lat: 47.67, lon: -122.12, count: 9000, users: 9e6, alt: 550, inc: 53, planes: 48, per: 15, color: 0, net: true, hint: 'Спутниковый интернет на низкой орбите, 53° наклонения.' },
  { id: 'sat:oneweb', name: 'Eutelsat OneWeb', op: 'Eutelsat', cc: 'GB', lat: 51.51, lon: -0.22, count: 650, users: 6e5, alt: 1200, inc: 87.9, planes: 12, per: 20, color: 1, net: true, hint: 'Интернет для бизнеса, кораблей и самолётов, почти полярные орбиты.' },
  { id: 'sat:kuiper', name: 'Amazon Kuiper', op: 'Amazon', cc: 'US', lat: 47.67, lon: -122.13, count: 200, users: 1e5, alt: 630, inc: 51.9, planes: 10, per: 10, color: 2, net: true, hint: 'Строящаяся группировка Amazon для спутникового интернета.' },
  { id: 'sat:iridium', name: 'Iridium NEXT', op: 'Iridium', cc: 'US', lat: 38.93, lon: -77.24, count: 66, users: 2.4e6, alt: 780, inc: 86.4, planes: 6, per: 11, color: 3, net: true, hint: 'Спутниковая связь в любой точке планеты, включая полюса.' },
  { id: 'sat:o3b', name: 'SES O3b mPOWER', op: 'SES', cc: 'LU', lat: 49.69, lon: 6.33, count: 20, users: 1.5e6, alt: 8062, inc: 0.1, planes: 1, per: 20, color: 4, net: true, hint: 'Средняя орбита над экватором, связь для островов и кораблей.' },
  { id: 'sat:gps', name: 'GPS', op: 'US Space Force', cc: 'US', lat: 38.8, lon: -104.52, count: 31, users: 0, alt: 20180, inc: 55, planes: 6, per: 5, color: 5, net: false, hint: 'Навигация и точное время. По нему сверяют часы многие сети.' },
  { id: 'sat:galileo', name: 'Galileo', op: 'EUSPA', cc: 'DE', lat: 48.09, lon: 11.28, count: 27, users: 0, alt: 23222, inc: 56, planes: 3, per: 9, color: 6, net: false, hint: 'Европейская навигационная система.' },
  { id: 'sat:glonass', name: 'ГЛОНАСС', op: 'Роскосмос', cc: 'RU', lat: 55.76, lon: 37.62, count: 24, users: 0, alt: 19130, inc: 64.8, planes: 3, per: 8, color: 7, net: false, hint: 'Российская навигационная система.' },
]
export const satNode = (c: Constellation, s: number): NetNode => ({ id: c.id, t: 'sat', p: 'sat', code: c.op, name: c.name, city: 'на орбите', cc: c.cc, s, lat: c.lat, lon: c.lon, dx: 0, dy: 0, srv: Math.max(12, Math.round(c.count * 0.4)), sat: c.count })
