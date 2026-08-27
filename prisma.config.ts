import 'dotenv/config'
import { defineConfig, env } from 'prisma/config'

type Env = { DATABASE_URL: string }

/**
 * Prisma 7 reads the connection URL from here rather than from the schema,
 * and no longer loads .env by itself — hence the import above.
 *
 * The datasource is attached only when DATABASE_URL is actually present.
 * `prisma generate` runs from postinstall and needs no database, so resolving
 * the variable eagerly failed every install that happens before the
 * environment is in place — a fresh clone, CI, or a build-only deploy. The
 * commands that do connect (migrate, studio) still receive it, and say plainly
 * that the datasource is missing when it is not set.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  ...(process.env.DATABASE_URL
    ? { datasource: { url: env<Env>('DATABASE_URL') } }
    : {}),
})
