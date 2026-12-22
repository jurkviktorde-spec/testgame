import { useEffect, useReducer, useRef } from 'preact/hooks'
/** A tiny store: components re-render only when the value they select has changed. */
export class Store<T extends object> {
  private subs = new Set<() => void>()
  constructor(public v: T) {}
  set(p: Partial<T>) { this.v = { ...this.v, ...p }; for (const f of [...this.subs]) f() }
  on(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f) } }
}
const same = (a: unknown, b: unknown) => Object.is(a, b) || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => Object.is(x, b[i])))
export function use<T extends object, R>(s: Store<T>, pick: (v: T) => R): R {
  const [, go] = useReducer<number, void>(n => n + 1, 0), last = useRef<R>(null as R), sel = useRef(pick); sel.current = pick; last.current = pick(s.v)
  useEffect(() => { const f = () => { const n = sel.current(s.v); if (!same(n, last.current)) { last.current = n; go() } }; f(); return s.on(f) }, [s])
  return last.current
}
