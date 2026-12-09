/* ------------------------------------------------------------------ *
 * Fetching a link someone pasted — safely.
 *
 * A board's data source is a URL chosen by whoever edits the board, and
 * this server goes and reads it. Left open, that is a way to make the
 * server read things only it can reach: the database port, a cloud
 * metadata endpoint, an admin page on the private network. So:
 *
 *  - only http and https;
 *  - every address a name resolves to is checked against the private and
 *    reserved ranges, *inside the connection's own DNS lookup* — checking
 *    first and connecting after would let a name answer differently the
 *    second time (DNS rebinding);
 *  - a literal IP is checked directly, since Node skips the lookup for one;
 *  - redirects are followed by hand, a few at most, and each hop goes
 *    through the same checks;
 *  - a hard ceiling on time and on size.
 *
 * SOURCES_ALLOW_PRIVATE=1 lifts the address check, for development against
 * a file served from localhost. It has no effect when NODE_ENV=production.
 * ------------------------------------------------------------------ */

import { lookup, type LookupAddress } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'

const MAX_BYTES = 2 * 1024 * 1024
const TIMEOUT_MS = 10_000
const MAX_REDIRECTS = 4

export class FetchRefused extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FetchRefused'
  }
}

const blocked = new net.BlockList()
for (const [range, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(range, bits, 'ipv4')
}
for (const [range, bits] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['64:ff9b::', 96],
] as const) {
  blocked.addSubnet(range, bits, 'ipv6')
}

// Like DEV_PREMIUM, ignored outright in production: a copied .env line must
// not be able to point this server at its own private network.
const allowPrivate = () => process.env.NODE_ENV !== 'production' && process.env.SOURCES_ALLOW_PRIVATE === '1'

/** An address this server must not be made to call. */
export function isBlockedAddress(address: string): boolean {
  if (allowPrivate()) return false
  // ::ffff:10.0.0.1 is 10.0.0.1 wearing an IPv6 coat.
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1]
  if (mapped) return blocked.check(mapped, 'ipv4')
  const family = net.isIP(address)
  if (family === 4) return blocked.check(address, 'ipv4')
  if (family === 6) return blocked.check(address, 'ipv6')
  return true
}

/**
 * The DNS lookup the socket itself uses. Node asks for one address or, with
 * happy-eyeballs, for all of them; either way every answer is vetted.
 */
function guardedLookup(
  hostname: string,
  options: { all?: boolean; family?: number },
  callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
) {
  lookup(hostname, { all: true, family: options.family ?? 0 }, (err, addresses) => {
    if (err) return callback(err, '')
    const list = addresses as LookupAddress[]
    if (!list.length) return callback(new Error(`No address for ${hostname}`), '')
    if (list.some((a) => isBlockedAddress(a.address))) {
      return callback(new FetchRefused(`${hostname} points at a private address, which cannot be read.`), '')
    }
    if (options.all) callback(null, list)
    else callback(null, list[0].address, list[0].family)
  })
}

export interface Fetched {
  body: string
  contentType: string
}

/** GET a public URL as text, within the limits above. */
export async function safeFetch(input: string): Promise<Fetched> {
  let url = new URL(input)
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await getOnce(url)
    if ('redirect' in res) {
      url = new URL(res.redirect, url)
      continue
    }
    return res
  }
  throw new FetchRefused('That link redirects too many times.')
}

function getOnce(url: URL): Promise<Fetched | { redirect: string }> {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return Promise.reject(new FetchRefused('Only http and https links can be read.'))
  }
  // Node does not look up a literal IP, so the lookup guard never sees it.
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(host) && isBlockedAddress(host)) {
    return Promise.reject(new FetchRefused('That address is private and cannot be read.'))
  }

  const client = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = client.get(
      url,
      {
        lookup: guardedLookup as never,
        headers: {
          'User-Agent': 'ColabAI-DataSource/1.0 (+live tables and charts)',
          Accept: 'text/csv, application/json;q=0.9, text/plain;q=0.8, */*;q=0.5',
        },
        timeout: TIMEOUT_MS,
      },
      (res) => {
        const status = res.statusCode ?? 0
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume()
          return resolve({ redirect: res.headers.location })
        }
        if (status < 200 || status >= 300) {
          res.resume()
          return reject(new FetchRefused(describeStatus(status)))
        }

        const declared = Number(res.headers['content-length'])
        if (declared > MAX_BYTES) {
          res.destroy()
          return reject(new FetchRefused('That file is larger than 2 MB.'))
        }

        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > MAX_BYTES) {
            res.destroy()
            reject(new FetchRefused('That file is larger than 2 MB.'))
            return
          }
          chunks.push(chunk)
        })
        res.on('end', () =>
          resolve({ body: Buffer.concat(chunks).toString('utf8'), contentType: String(res.headers['content-type'] ?? '') }),
        )
        res.on('error', reject)
      },
    )
    // A whole-request ceiling as well as the idle one, so a trickle cannot hold a slot.
    const deadline = setTimeout(() => req.destroy(new FetchRefused('That link took too long to answer.')), TIMEOUT_MS)
    req.on('timeout', () => req.destroy(new FetchRefused('That link took too long to answer.')))
    req.on('error', (error) => reject(error))
    req.on('close', () => clearTimeout(deadline))
  })
}

function describeStatus(status: number): string {
  if (status === 401 || status === 403) return `The link answered ${status}: it needs a sign-in, so it is not public.`
  if (status === 404) return 'The link answered 404: nothing is there.'
  if (status === 429) return 'The link answered 429: it is rate-limiting requests. Try a slower refresh.'
  return `The link answered ${status}.`
}

/** A message fit for a person, whatever went wrong. */
export function explain(error: unknown): string {
  if (error instanceof FetchRefused) return error.message
  const code = (error as NodeJS.ErrnoException)?.code
  if (code === 'ENOTFOUND') return 'That address does not exist.'
  if (code === 'ECONNREFUSED') return 'Nothing answered at that address.'
  if (code === 'CERT_HAS_EXPIRED' || code?.startsWith('ERR_TLS') || code?.includes('CERT')) {
    return 'That site’s security certificate is not valid.'
  }
  return 'The link could not be read.'
}
