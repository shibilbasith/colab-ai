import { PrismaMariaDb } from '@prisma/adapter-mariadb'
import { PrismaClient } from '@prisma/client'
import { env } from './env'

/**
 * Prisma 7 talks to the database through a driver adapter rather than its own
 * native engine. The mariadb driver is the supported one for MySQL over TCP.
 *
 * The URL is taken apart here rather than handed over as a string, because a
 * hosted database wants TLS and the two readers of DATABASE_URL spell that
 * differently: `prisma migrate` understands Prisma's own `?sslaccept=` query
 * parameter, while the driver wants an `ssl` option on the pool. Parsing lets
 * one URL serve both — the query string stays Prisma's business, and
 * DATABASE_SSL says what the pool should do.
 */
const url = new URL(env.databaseUrl)

const adapter = new PrismaMariaDb({
  host: url.hostname,
  port: Number(url.port) || 3306,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: decodeURIComponent(url.pathname.slice(1)),
  // A hosted database is usually fronted by a certificate signed by the
  // provider's own CA rather than a public root, so without that CA the chain
  // cannot be verified. The connection is encrypted either way.
  ...(env.database.ssl
    ? { ssl: env.database.ca ? { ca: env.database.ca } : { rejectUnauthorized: false } }
    : {}),
})

export const db = new PrismaClient({ adapter })
