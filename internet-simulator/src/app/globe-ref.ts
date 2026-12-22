import type { Globe } from '../globe/globe'
/** The one globe of the app, available as soon as it has been created. */
export const G: { v: Globe | null } = { v: null }
