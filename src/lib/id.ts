const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

export function uid(prefix = 'el'): string {
  let out = ''
  const bytes = new Uint8Array(10)
  crypto.getRandomValues(bytes)
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length]
  return `${prefix}_${out}`
}

/** Deterministic 32-bit hash — used to seed the sketchy renderer. */
export function hashSeed(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) % 2147483
}
