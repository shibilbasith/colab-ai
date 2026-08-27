import 'dotenv/config'
import { defineConfig, env } from 'prisma/config'

type Env = { DATABASE_URL: string }

/**
 * Prisma 7 reads the connection URL from here rather than from the schema,
 * and no longer loads .env by itself — hence the import above.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: env<Env>('DATABASE_URL') },
})
