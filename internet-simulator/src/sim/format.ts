const NB = '\u00a0'
export function int(n: number): string { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, NB) }
/** "8,4 млн", "3,1 млрд", "12 400": the single way numbers of people, devices and servers are written everywhere. */
export function big(n: number): string {
  n = Math.round(n)
  if (n < 100000) return int(n)
  const f = (v: number, u: string) => (v >= 100 ? Math.round(v).toString() : v.toFixed(1).replace('.', ',').replace(',0', '')) + NB + u
  if (n < 999500) return f(n / 1e3, 'тыс.')
  if (n < 999.5e6) return f(n / 1e6, 'млн')
  return (n / 1e9).toFixed(2).replace('.', ',') + NB + 'млрд'
}
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(Math.round(n)) % 100, b = a % 10
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many
}
export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}${NB}с`
  const m = Math.floor(s / 60); if (m < 60) return `${m}${NB}мин` + (m < 10 && s % 60 ? ` ${s % 60}${NB}с` : '')
  const h = Math.floor(m / 60); if (h < 24) return `${h}${NB}ч` + (m % 60 ? ` ${m % 60}${NB}мин` : '')
  const d = Math.floor(h / 24); return `${d}${NB}${plural(d, 'день', 'дня', 'дней')}` + (h % 24 ? ` ${h % 24}${NB}ч` : '')
}
export const pct = (v: number, d = 0) => (v * 100).toFixed(d).replace('.', ',') + '%'
/** Uptime without rounding a real outage up to a clean 100%. */
export function uptimePct(v: number): string { return v >= 1 ? '100%' : Math.min(99.999, Math.floor(v * 1e5) / 1e3).toFixed(3).replace('.', ',') + '%' }
