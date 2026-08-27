import argon2 from 'argon2'

/** OWASP's argon2id baseline: 19 MiB, 2 passes. */
const OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const

export const hashPassword = (plain: string) => argon2.hash(plain, OPTIONS)

/**
 * Verifying against a Google-only account (no hash) still burns the same work,
 * so "this email exists but has no password" cannot be read off the clock.
 */
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$Yx0kIHOEnPPYQlmVN0dLg0hMk3rrJyRQV+VYlIQuAo0'

export async function verifyPassword(hash: string | null, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash ?? DUMMY_HASH, plain)
  } catch {
    return false
  }
}
