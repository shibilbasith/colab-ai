/* ------------------------------------------------------------------ *
 * The collaboration server.
 *
 * One room per board, held in memory and mirrored to PostgreSQL, relaying
 * element-level deltas between everyone connected to that board.
 *
 * Two things are decided here and nowhere else:
 *
 *  - Who you are. The upgrade is rejected outright without a valid session
 *    cookie, and the Peer broadcast to the room is built from the database
 *    row, never from anything the client said. A client cannot rename itself
 *    into someone else or hand itself a colour that is not its own.
 *
 *  - What you may do. Every inbound write is checked against the sender's
 *    role on this board. The store's canEdit() in the browser is an
 *    affordance that greys out a button; this is the boundary that holds.
 * ------------------------------------------------------------------ */

import { Role } from '@prisma/client'
import fastifyCookie from '@fastify/cookie'
import type { FastifyInstance } from 'fastify'
import type { IncomingMessage } from 'node:http'
import { randomUUID } from 'node:crypto'
import type { Duplex } from 'node:stream'
import { WebSocketServer, type WebSocket } from 'ws'
import { canComment, canEdit, roleOn } from '../boards/membership'
import { db } from '../db'
import { AT_COOKIE } from '../env'
import { verifyAccessToken } from '../auth/tokens'
import { initialsOf } from '../users'
import { setRoomBridge } from './rooms'
import {
  applyDelta,
  SYNC_PATH,
  type ClientMessage,
  type DocDelta,
  type ServerMessage,
} from '../../src/state/protocol'
import type { CanvasElement, CommentThread, DocBlock, DocBlockType, Peer, ViewRect } from '../../src/types'
import { emptyFacilitation, reduce, viewFor, type Facilitation } from '../../src/state/facilitation'
import { MIN_EVERY, patchFor } from '../../src/lib/datasource'
import { readSource } from '../sources/read'
import { notifyMentions } from '../notifications/routes'
import { boardSearchText } from '../../src/lib/searchtext'

/** A laptop that sleeps or a yanked cable never sends a close frame. */
const HEARTBEAT_MS = 15_000
/** Close code for "this board is gone" — inside the 4000-4999 app range. */
const BOARD_GONE = 4004
const SAVE_DEBOUNCE_MS = 1500
/** How often open boards are checked for live blocks that are due a re-read. */
const SOURCE_TICK_MS = 30_000
/** Per board per tick, so one board of a hundred live tables cannot starve the rest. */
const SOURCE_BATCH = 8
/** Generous for prose, but a ceiling: one block is one paragraph. */
const DOC_BLOCK_MAX_HTML = 20_000
const DOC_MAX_BLOCKS = 5_000
const DOC_BLOCK_TYPES = new Set<DocBlockType>([
  'p', 'h1', 'h2', 'h3', 'bullet', 'numbered', 'todo', 'toggle', 'quote', 'callout', 'code', 'divider',
])

interface Member {
  socket: WebSocket
  peer: Peer
  role: Role
  /** Cleared on every ping, set again by the client's pong. */
  alive: boolean
}

interface Room {
  boardId: string
  boardName: string
  /** Which starter document to build, while `elements` is still null. */
  template: string | null
  elements: CanvasElement[] | null
  comments: CommentThread[]
  /** The written document beside the canvas, in reading order. */
  docBlocks: DocBlock[]
  /** The shared timer. Not saved. */
  facil: Facilitation
  members: Map<WebSocket, Member>
  saveTimer?: NodeJS.Timeout
  dirty: boolean
  /** Live blocks being re-read right now, so a tick and a click do not both fetch. */
  refreshing: Set<string>
}

interface BoardDoc {
  elements: CanvasElement[] | null
  comments: CommentThread[]
  docBlocks?: DocBlock[]
  template?: string
}

/**
 * Keep only well-formed blocks. The HTML itself is sanitised by every client
 * before it is rendered; this bounds the shape and the size of what the room
 * will hold and write back.
 */
function cleanDocDelta(delta: DocDelta | undefined): DocDelta | null {
  if (!delta || !Array.isArray(delta.upserts) || !Array.isArray(delta.removes) || !Array.isArray(delta.order)) {
    return null
  }
  const upserts: DocBlock[] = []
  for (const b of delta.upserts) {
    if (!b || typeof b.id !== 'string' || !DOC_BLOCK_TYPES.has(b.type)) continue
    if (typeof b.html !== 'string' || b.html.length > DOC_BLOCK_MAX_HTML) continue
    upserts.push({
      id: b.id.slice(0, 64),
      type: b.type,
      html: b.html,
      ...(b.type === 'todo' ? { checked: !!b.checked } : {}),
      ...(typeof b.icon === 'string' && b.icon ? { icon: b.icon.slice(0, 16) } : {}),
      ...(b.indent ? { indent: Math.max(0, Math.min(3, Math.floor(Number(b.indent)) || 0)) } : {}),
      author: String(b.author ?? '').slice(0, 64),
      updatedAt: Number(b.updatedAt) || Date.now(),
    })
  }
  return {
    upserts,
    removes: delta.removes.filter((id) => typeof id === 'string'),
    order: delta.order.filter((id) => typeof id === 'string').slice(0, DOC_MAX_BLOCKS),
  }
}

/**
 * Replies in `next` that were not in `prev`, written by this connection, that
 * mention someone. Only the sender's own new replies count: the comment list
 * travels whole, and re-sending someone else's reply must not notify again.
 */
function newMentions(prev: CommentThread[], next: CommentThread[], authorPeerId: string) {
  const seen = new Set<string>()
  for (const t of prev) for (const r of t.replies ?? []) seen.add(r.id)
  const out: { threadId: string; body: string; mentions: string[] }[] = []
  for (const t of next) {
    if (!t || !Array.isArray(t.replies)) continue
    for (const r of t.replies) {
      if (!r || seen.has(r.id) || r.authorId !== authorPeerId) continue
      if (!Array.isArray(r.mentions) || !r.mentions.length) continue
      out.push({ threadId: String(t.id), body: String(r.body ?? ''), mentions: r.mentions.filter((m) => typeof m === 'string') })
    }
  }
  return out
}

/** A viewport rectangle, or nothing: four finite numbers with a positive size. */
function cleanView(view: unknown): ViewRect | null {
  if (!view || typeof view !== 'object') return null
  const { x, y, w, h } = view as Record<string, unknown>
  const ok = [x, y, w, h].every((n) => typeof n === 'number' && Number.isFinite(n))
  if (!ok || (w as number) <= 0 || (h as number) <= 0) return null
  return { x: x as number, y: y as number, w: w as number, h: h as number }
}

export function createSyncServer(app: FastifyInstance) {
  const rooms = new Map<string, Room>()
  const wss = new WebSocketServer({ noServer: true })

  setRoomBridge({
    // The board list reads presence through this: one entry per person, not
    // per socket, so someone with two tabs open is one avatar.
    online: (boardIds) => {
      const online = new Map<string, { userId: string; name: string; initials: string; color: string }[]>()
      for (const boardId of boardIds) {
        const room = rooms.get(boardId)
        if (!room || room.members.size === 0) continue
        const byUser = new Map<string, { userId: string; name: string; initials: string; color: string }>()
        for (const { peer } of room.members.values()) {
          byUser.set(peer.userId, {
            userId: peer.userId,
            name: peer.name,
            initials: peer.initials,
            color: peer.color,
          })
        }
        online.set(boardId, [...byUser.values()])
      }
      return online
    },

    // The board is about to be deleted: cancel the pending save so it cannot
    // recreate nothing, and close every socket with a code the client reads
    // as "do not reconnect".
    close: (boardId) => {
      const room = rooms.get(boardId)
      if (!room) return
      clearTimeout(room.saveTimer)
      room.dirty = false
      rooms.delete(boardId)
      for (const [socket] of room.members) socket.close(BOARD_GONE, 'board_deleted')
      room.members.clear()
      app.log.info(`[board ${boardId}] room closed — board deleted`)
    },

    // Writes are checked against member.role, so updating it here is what
    // actually changes what they can do; the message tells their UI.
    setRole: (boardId, userId, role) => {
      const room = rooms.get(boardId)
      if (!room) return
      for (const [socket, member] of room.members) {
        if (member.peer.userId !== userId) continue
        if (!role) {
          socket.close()
          continue
        }
        member.role = role
        member.peer = { ...member.peer, role }
        send(socket, { t: 'role', role })
        broadcast(room, { t: 'presence', peer: member.peer }, socket)
      }
    },
  })

  const send = (socket: WebSocket, msg: ServerMessage) => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg))
  }

  const broadcast = (room: Room, msg: ServerMessage, except?: WebSocket) => {
    for (const [socket] of room.members) if (socket !== except) send(socket, msg)
  }

  /* ----------------------------- persistence ---------------------------- */

  const flush = async (room: Room) => {
    if (!room.dirty) return
    room.dirty = false
    try {
      await db.board.update({
        where: { id: room.boardId },
        data: {
          doc: {
            elements: room.elements,
            comments: room.comments,
            docBlocks: room.docBlocks,
            // Kept so a board nobody has opened yet still knows what it was
            // created from, even after an empty save.
            ...(room.template ? { template: room.template } : {}),
          } as never,
          // Kept beside the document so search reads one text column, not
          // every board's JSON — which can hold whole images.
          searchText: boardSearchText(room),
        },
      })
    } catch (error) {
      // Losing a write is bad but disconnecting the room over it is worse;
      // the next change re-marks it dirty and tries again.
      room.dirty = true
      app.log.error({ err: error, boardId: room.boardId }, 'board save failed')
    }
  }

  const scheduleSave = (room: Room) => {
    room.dirty = true
    clearTimeout(room.saveTimer)
    room.saveTimer = setTimeout(() => void flush(room), SAVE_DEBOUNCE_MS)
  }

  /* -------------------------------- rooms ------------------------------- */

  async function openRoom(boardId: string): Promise<Room | null> {
    const existing = rooms.get(boardId)
    if (existing) return existing

    const board = await db.board.findUnique({
      where: { id: boardId },
      select: { id: true, name: true, doc: true },
    })
    if (!board) return null

    const doc = (board.doc ?? {}) as Partial<BoardDoc>
    const room: Room = {
      boardId: board.id,
      boardName: board.name,
      template: typeof doc.template === 'string' ? doc.template : null,
      elements: Array.isArray(doc.elements) ? doc.elements : null,
      comments: Array.isArray(doc.comments) ? doc.comments : [],
      docBlocks: Array.isArray(doc.docBlocks) ? doc.docBlocks : [],
      // A timer does not outlive the room.
      facil: emptyFacilitation(),
      members: new Map(),
      dirty: false,
      refreshing: new Set(),
    }
    rooms.set(boardId, room)
    return room
  }

  /* ------------------------------- upgrade ------------------------------ */

  /** Resolve the session cookie and board access, or explain the refusal. */
  async function authorize(req: IncomingMessage) {
    const cookies = fastifyCookie.parse(req.headers.cookie ?? '')
    const token = cookies[AT_COOKIE]
    if (!token) return { error: '401 Unauthorized' } as const

    const claims = verifyAccessToken(app, token)
    if (!claims) return { error: '401 Unauthorized' } as const

    const url = new URL(req.url ?? '/', 'http://localhost')
    const boardId = url.searchParams.get('board')
    if (!boardId) return { error: '400 Bad Request' } as const

    const role = await roleOn(boardId, claims.sub)
    if (!role) return { error: '403 Forbidden' } as const

    const user = await db.user.findUnique({ where: { id: claims.sub } })
    if (!user) return { error: '401 Unauthorized' } as const

    return { user, role, boardId } as const
  }

  app.server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = (req.url ?? '').split('?')[0]
    // Anything else on this server — Vite's HMR socket in development — is
    // not ours to answer.
    if (path !== SYNC_PATH) return

    void (async () => {
      const auth = await authorize(req).catch(() => ({ error: '500 Internal Server Error' }) as const)
      if ('error' in auth) {
        // Refused before the handshake: an unauthenticated socket never opens.
        socket.write(`HTTP/1.1 ${auth.error}\r\nConnection: close\r\n\r\n`)
        socket.destroy()
        return
      }

      const room = await openRoom(auth.boardId)
      if (!room) {
        socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
        socket.destroy()
        return
      }

      wss.handleUpgrade(req, socket, head, (ws) => join(ws, room, auth.user, auth.role))
    })()
  })

  /* ------------------------------ membership ---------------------------- */

  function join(
    socket: WebSocket,
    room: Room,
    user: { id: string; name: string; color: string },
    role: Role,
  ) {
    // Built here, from the row — not from anything the client will send.
    const peer: Peer = {
      id: `${user.id}:${randomUUID().slice(0, 8)}`,
      userId: user.id,
      name: user.name,
      color: user.color,
      initials: initialsOf(user.name),
      role,
      cursor: null,
      selection: [],
      tool: 'select',
      docBlock: null,
      docCaret: null,
      lastSeen: Date.now(),
    }

    const member: Member = { socket, peer, role, alive: true }
    const others = [...room.members.values()].map((m) => m.peer)
    room.members.set(socket, member)

    socket.on('pong', () => {
      member.alive = true
    })

    send(socket, {
      t: 'init',
      self: peer,
      peers: others,
      boardId: room.boardId,
      boardName: room.boardName,
      role,
      template: room.template,
      elements: room.elements,
      comments: room.comments,
      docBlocks: room.docBlocks,
      facil: viewFor(room.facil, Date.now(), user.id),
    })
    broadcast(room, { t: 'joined', peer }, socket)
    log(room, `${user.name} joined`)

    socket.on('message', (raw) => {
      let msg: ClientMessage
      try {
        msg = JSON.parse(String(raw)) as ClientMessage
      } catch {
        return
      }

      switch (msg.t) {
        case 'presence': {
          // Only the volatile fields are taken from the client; identity and
          // role are re-stamped from what the server already decided.
          const { cursor, selection, tool, docBlock, docCaret, view } = msg.presence ?? {}
          member.peer = {
            ...member.peer,
            cursor: cursor ?? null,
            selection: Array.isArray(selection) ? selection : [],
            tool: tool ?? member.peer.tool,
            docBlock: typeof docBlock === 'string' ? docBlock.slice(0, 64) : null,
            docCaret: typeof docCaret === 'number' && docCaret >= 0 ? Math.floor(docCaret) : null,
            view: cleanView(view),
            lastSeen: Date.now(),
          }
          broadcast(room, { t: 'presence', peer: member.peer }, socket)
          break
        }

        case 'ops':
          if (!canEdit(member.role)) return send(socket, { t: 'denied', reason: 'read_only' })
          room.elements = applyDelta(room.elements ?? [], msg.delta)
          scheduleSave(room)
          broadcast(room, { t: 'ops', from: peer.id, delta: msg.delta }, socket)
          break

        case 'docOps': {
          if (!canEdit(member.role)) return send(socket, { t: 'denied', reason: 'read_only' })
          const delta = cleanDocDelta(msg.delta)
          if (!delta) return
          room.docBlocks = applyDelta(room.docBlocks, delta).slice(0, DOC_MAX_BLOCKS)
          scheduleSave(room)
          broadcast(room, { t: 'docOps', from: peer.id, delta }, socket)
          break
        }

        case 'comments': {
          if (!canComment(member.role)) return send(socket, { t: 'denied', reason: 'no_comments' })
          if (!Array.isArray(msg.comments)) return
          const mentioned = newMentions(room.comments, msg.comments, member.peer.id)
          if (mentioned.length) {
            void notifyMentions(room.boardId, { id: user.id, name: user.name }, mentioned).catch((error) => {
              app.log.error({ err: error, boardId: room.boardId }, 'mention notification failed')
            })
          }
          room.comments = msg.comments
          scheduleSave(room)
          broadcast(room, { t: 'comments', from: peer.id, comments: msg.comments }, socket)
          break
        }

        case 'rename': {
          if (!canEdit(member.role)) return send(socket, { t: 'denied', reason: 'read_only' })
          const name = String(msg.name ?? '').trim().slice(0, 200)
          if (!name || name === room.boardName) return
          // The title lives on the board row, not in the document blob, so it
          // is written straight through rather than riding the doc debounce.
          room.boardName = name
          void db.board.update({ where: { id: room.boardId }, data: { name } }).catch((error) => {
            app.log.error({ err: error, boardId: room.boardId }, 'board rename failed')
          })
          broadcast(room, { t: 'rename', from: peer.id, name }, socket)
          break
        }

        case 'facil': {
          const actor = { userId: user.id, name: user.name, role: member.role }
          const next = reduce(room.facil, msg.action, actor, Date.now())
          // Refused or a no-op: nothing to tell anyone. The UI only offers
          // what the role allows, so this is a stale tab, not a person.
          if (!next) return
          room.facil = next
          // One view per person: while a vote is open, each sees only their own dots.
          const now = Date.now()
          for (const [other, m] of room.members) {
            send(other, { t: 'facil', view: viewFor(room.facil, now, m.peer.userId) })
          }
          break
        }

        case 'summon':
          // Moving everyone's camera is running the session, which is the
          // editors' job — the same line the timer draws.
          if (!canEdit(member.role)) return
          broadcast(room, { t: 'summon', peerId: member.peer.id, name: member.peer.name }, socket)
          break

        case 'refreshSource':
          if (!canEdit(member.role)) return send(socket, { t: 'denied', reason: 'read_only' })
          if (typeof msg.id === 'string') void refreshSource(room, msg.id)
          break

        case 'full':
          if (!canEdit(member.role)) return send(socket, { t: 'denied', reason: 'read_only' })
          // Only ever legitimate for a board that has no document yet; past
          // that point a full replace would be one client clobbering the room.
          if (room.elements !== null) return
          room.elements = msg.elements
          room.comments = msg.comments
          scheduleSave(room)
          broadcast(room, { t: 'full', from: peer.id, elements: msg.elements, comments: msg.comments }, socket)
          break
      }
    })

    const drop = () => {
      if (!room.members.delete(socket)) return
      log(room, `${user.name} left`)
      broadcast(room, { t: 'left', id: peer.id })

      if (room.members.size === 0) {
        // Write the room out before letting it fall out of memory.
        clearTimeout(room.saveTimer)
        void flush(room).finally(() => {
          if (rooms.get(room.boardId)?.members.size === 0) rooms.delete(room.boardId)
        })
      }
    }
    socket.on('close', drop)
    socket.on('error', drop)
  }

  const log = (room: Room, line: string) =>
    app.log.info(`[board ${room.boardId}] ${line} — ${room.members.size} connected`)

  /* ----------------------------- live sources ---------------------------- */

  /**
   * Re-read one live block and put the result on the board. The room is the
   * only writer: however many people have the board open, the link is read
   * once, and everyone receives the new rows as an ordinary change.
   *
   * A failure is written onto the block too — its time and its reason — so
   * the panel can say what went wrong, and so a broken link waits for its
   * next turn instead of being retried every tick.
   */
  async function refreshSource(room: Room, id: string) {
    const source = liveBlock(room, id)?.source
    if (!source || room.refreshing.has(id)) return
    room.refreshing.add(id)
    try {
      const result = await readSource(source.url, source.path)
      // Read again: the board moved on while the link was being fetched, and
      // the block may have been moved, edited, disconnected or deleted.
      const el = liveBlock(room, id)
      if (!el?.source || rooms.get(room.boardId) !== room) return

      const ok = !('error' in result)
      const patch = ok ? patchFor(el, result.data) : {}
      const next = {
        ...el,
        ...patch,
        source: { ...el.source, fetchedAt: Date.now(), error: ok ? null : result.error },
        updatedAt: Date.now(),
      } as CanvasElement

      room.elements = (room.elements ?? []).map((e) => (e.id === id ? next : e))
      scheduleSave(room)
      broadcast(room, { t: 'ops', from: 'server', delta: { upserts: [next], removes: [], order: room.elements.map((e) => e.id) } })
      broadcast(room, { t: 'sourceRefreshed', id, ok })
    } finally {
      room.refreshing.delete(id)
    }
  }

  function liveBlock(room: Room, id: string) {
    const el = room.elements?.find((e) => e.id === id)
    return el && el.family === 'block' && (el.kind === 'table' || el.kind === 'chart') ? el : null
  }

  // Only boards someone has open are refreshed: nobody is looking at the
  // others, and they catch up within a tick of being opened.
  const sourceTicker = setInterval(() => {
    const now = Date.now()
    for (const room of rooms.values()) {
      if (!room.members.size || !room.elements) continue
      let started = 0
      for (const el of room.elements) {
        if (started >= SOURCE_BATCH) break
        if (el.family !== 'block' || (el.kind !== 'table' && el.kind !== 'chart')) continue
        const source = el.source
        if (!source?.every || room.refreshing.has(el.id)) continue
        if (now - (source.fetchedAt ?? 0) < Math.max(MIN_EVERY, source.every)) continue
        started++
        void refreshSource(room, el.id)
      }
    }
  }, SOURCE_TICK_MS)
  sourceTicker.unref?.()

  /* ------------------------------ heartbeat ----------------------------- */

  // Drop connections that stopped answering rather than leaving ghosts in the
  // room: a browser that crashes or sleeps often never sends a close frame.
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const [socket, member] of room.members) {
        if (!member.alive) {
          socket.terminate()
          continue
        }
        member.alive = false
        socket.ping()
      }
    }
  }, HEARTBEAT_MS)
  heartbeat.unref?.()

  /** Flush every open room — for SIGTERM, where the debounce will not fire. */
  const shutdown = async () => {
    clearInterval(heartbeat)
    clearInterval(sourceTicker)
    for (const room of rooms.values()) clearTimeout(room.saveTimer)
    await Promise.all([...rooms.values()].map(flush))
  }

  return { shutdown }
}
