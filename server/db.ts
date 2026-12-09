import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import { env } from './env'

/**
 * Prisma 7 talks to the database through a driver adapter rather than its own
 * native engine; for PostgreSQL that is node-postgres.
 *
 * TLS is the URL's business: a hosted database such as Neon hands out a URL
 * ending in `?sslmode=require`, and a local one needs nothing. Both readers of
 * DATABASE_URL — this pool and `prisma migrate` — understand that parameter,
 * so one URL serves both.
 */
const adapter = new PrismaPg({ connectionString: env.databaseUrl })

export const db = new PrismaClient({ adapter })
