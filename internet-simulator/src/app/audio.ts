/** All sounds are made on the fly, no sound files are needed. */
export type Sfx = 'tap' | 'alarm' | 'fix' | 'weld' | 'stage' | 'back' | 'done' | 'off' | 'on' | 'build' | 'award' | 'warn' | 'fail'
let ctx: AudioContext | null = null, master: GainNode, bed: GainNode | null = null, noise: AudioBuffer
const opt = { sound: true, ambient: true, volume: 0.6 }
function start() {
  if (ctx) return ctx; const C = window.AudioContext; if (!C) return null
  ctx = new C(); master = ctx.createGain(); master.gain.value = opt.volume; const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination)
  noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = noise.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 6 }
  return ctx
}
function tone(f: number, t: number, len: number, vol: number, type: OscillatorType = 'sine', to = f) { const c = ctx!, o = c.createOscillator(), g = c.createGain(), a = c.currentTime + t; o.type = type; o.frequency.setValueAtTime(f, a); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, a + len); g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(vol, a + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, a + len); o.connect(g); g.connect(master); o.start(a); o.stop(a + len + 0.05) }
function hiss(t: number, len: number, vol: number, f: number, q = 1) { const c = ctx!, s = c.createBufferSource(), g = c.createGain(), b = c.createBiquadFilter(), a = c.currentTime + t; s.buffer = noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(vol, a); g.gain.exponentialRampToValueAtTime(0.0001, a + len); s.connect(b); b.connect(g); g.connect(master); s.start(a, Math.random() * 2); s.stop(a + len + 0.05) }
const S: Record<Sfx, () => void> = {
  tap: () => tone(620, 0, 0.05, 0.05, 'triangle', 480),
  alarm: () => { for (const [i, f] of [392, 311, 392].entries()) tone(f, i * 0.17, 0.2, 0.16, 'triangle') },
  warn: () => { tone(440, 0, 0.14, 0.1, 'triangle'); tone(440, 0.2, 0.14, 0.08, 'triangle') },
  fix: () => { tone(300, 0, 0.12, 0.12, 'triangle', 520); tone(660, 0.1, 0.2, 0.09) },
  weld: () => { for (let i = 0; i < 6; i++) hiss(i * 0.07 + Math.random() * 0.03, 0.05, 0.5, 3200 + Math.random() * 2600, 3) },
  stage: () => { tone(523, 0, 0.1, 0.07, 'triangle'); tone(659, 0.09, 0.16, 0.07, 'triangle') },
  back: () => { for (const [i, f] of [392, 494, 587, 784].entries()) tone(f, i * 0.08, 0.35, 0.09) },
  done: () => { for (const [i, f] of [392, 523, 659, 784, 1047].entries()) tone(f, i * 0.09, 0.6, 0.1); hiss(0.1, 0.9, 0.12, 5000, 0.6) },
  off: () => { tone(340, 0, 0.5, 0.14, 'sawtooth', 60); hiss(0, 0.12, 0.4, 900) },
  on: () => { tone(90, 0, 0.7, 0.1, 'sawtooth', 330); tone(660, 0.5, 0.25, 0.07) },
  build: () => { for (let i = 0; i < 3; i++) { hiss(i * 0.13, 0.08, 0.7, 700, 2); tone(160 + i * 40, i * 0.13, 0.1, 0.14, 'square') } },
  award: () => { for (const [i, f] of [659, 784, 988, 1319].entries()) tone(f, i * 0.1, 0.7, 0.09, 'triangle') },
  fail: () => { for (const [i, f] of [330, 277, 220].entries()) tone(f, i * 0.2, 0.4, 0.13, 'triangle') },
}
export const audio = {
  play(n: Sfx) { if (!opt.sound || document.visibilityState === 'hidden') return; if (!ctx) return; if (ctx.state === 'suspended') void ctx.resume(); S[n]() },
  /** Browsers allow sound only after the first touch. */
  unlock() { if (!start()) return; void ctx!.resume(); this.bed() },
  bed() {
    if (!ctx) return; const want = opt.sound && opt.ambient
    if (want && !bed) { bed = ctx.createGain(); bed.gain.value = 0; bed.connect(master); const n = ctx.createBufferSource(), lp = ctx.createBiquadFilter(); n.buffer = noise; n.loop = true; lp.type = 'lowpass'; lp.frequency.value = 260; n.connect(lp); lp.connect(bed); n.start(); for (const [f, v] of [[55, 0.16], [82.6, 0.09], [110.3, 0.05]]) { const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); o.frequency.value = f; g.gain.value = v; l.frequency.value = 0.05 + v * 0.3; lg.gain.value = v * 0.4; l.connect(lg); lg.connect(g.gain); o.connect(g); g.connect(bed); o.start(); l.start() } }
    bed?.gain.setTargetAtTime(want ? 0.13 : 0, ctx.currentTime, 0.8)
  },
  set(o: Partial<typeof opt>) { Object.assign(opt, o); if (ctx) { master.gain.setTargetAtTime(opt.volume, ctx.currentTime, 0.05); this.bed() } },
  pause(v: boolean) { if (ctx) void (v ? ctx.suspend() : ctx.resume()) },
}
