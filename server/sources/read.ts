/* ------------------------------------------------------------------ *
 * A link, read into table data.
 *
 * The one path both the preview route and the board refresher take, so a
 * link that previews cleanly refreshes the same way. Fetches share a small
 * pool: a board full of live blocks refreshing at once should queue, not
 * open fifty sockets.
 * ------------------------------------------------------------------ */

import { readBody, resolveLink, type ReadResult } from '../../src/lib/datasource'
import { explain, safeFetch } from './fetch'

const POOL = 4
let active = 0
const waiting: (() => void)[] = []

async function inPool<T>(work: () => Promise<T>): Promise<T> {
  if (active >= POOL) await new Promise<void>((resolve) => waiting.push(resolve))
  active++
  try {
    return await work()
  } finally {
    active--
    waiting.shift()?.()
  }
}

export async function readSource(url: string, path?: string): Promise<ReadResult> {
  const link = resolveLink(url)
  if ('error' in link) return link
  try {
    const { body, contentType } = await inPool(() => safeFetch(link.fetchUrl))
    return readBody(body, contentType, link.kind, path)
  } catch (error) {
    return { error: explain(error) }
  }
}
