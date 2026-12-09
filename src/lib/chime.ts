/* ------------------------------------------------------------------ *
 * A short, soft two-note chime for "time's up". Synthesised rather than
 * shipped as a file: two sine tones with a fast attack and a slow fade.
 * Browsers only allow sound after the page has had a click, which anyone
 * running a timer has already given it; if not, it stays silent.
 * ------------------------------------------------------------------ */

let ctx: AudioContext | null = null

export function chime(): void {
  try {
    ctx ??= new AudioContext()
    const start = ctx.currentTime
    for (const [freq, at] of [
      [880, 0],
      [1318.5, 0.16],
    ] as const) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0, start + at)
      gain.gain.linearRampToValueAtTime(0.14, start + at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 1.1)
      osc.connect(gain).connect(ctx.destination)
      osc.start(start + at)
      osc.stop(start + at + 1.2)
    }
  } catch {
    /* no audio here — the chip still says it */
  }
}
