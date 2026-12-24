import { readFile } from 'node:fs/promises'
import { Geo, type Loader } from '../src/isp/geo'
export const loader: Loader = async p => { try { return new Uint8Array(await readFile(new URL(`../public/map/${p}`, import.meta.url))) } catch { return null } }
export const newGeo = () => new Geo(loader)
