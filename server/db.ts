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
    : // MySQL 8 defaults to caching_sha2_password. The first login of a user
      // the server has no cached hash for sends the password RSA-encrypted,
      // and the driver will not ask the server for that public key unless it
      // is told to — otherwise every connection fails at the handshake and
      // the pool reports a timeout with no connections at all. Over TLS the
      // exchange is already encrypted and the key is never needed.
      { allowPublicKeyRetrieval: true }),
})

export const db = new PrismaClient({ adapter })
