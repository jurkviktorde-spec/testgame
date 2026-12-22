/** Recorded measurements are too big for the save file, so the worker keeps them in IndexedDB, one entry per world. */
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('internet-sim', 1); r.onupgradeneeded = () => r.result.createObjectStore('metrics'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
let db: Promise<IDBDatabase> | null = null
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try { const d = await (db ??= open()); return await new Promise<T>((ok, no) => { const q = f(d.transaction('metrics', mode).objectStore('metrics')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) }) } catch { return undefined }
}
export const putMetrics = (key: string, v: unknown) => run('readwrite', s => s.put(v, key))
export const getMetrics = (key: string) => run<unknown>('readonly', s => s.get(key))
export const delMetrics = (key: string) => run('readwrite', s => s.delete(key))
