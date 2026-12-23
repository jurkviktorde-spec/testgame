/**
 * The game always lives by the clock of the device. Only a test build (VITE_TEST) can move the clock of the game;
 * in a release build the constant is false, and the bundler removes the whole mechanism.
 */
export const TEST: boolean = import.meta.env?.VITE_TEST === '1'
export const shift = { wall: 0, mono: 0 }
export const wallNow = () => (TEST ? Date.now() + shift.wall : Date.now())
export const monoNow = () => (TEST ? performance.now() + shift.mono : performance.now())
