/* ------------------------------------------------------------------ *
 * The collaboration server.
 *
 * One room per board, held in memory and mirrored to MySQL, relaying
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
import { applyDelta, SYNC_PATH, type ClientMessage, type ServerMessage } from '../../src/state/protocol'
import type { CanvasElement, CommentThread, Peer } from '../../src/types'

/** A laptop that sleeps or a yanked cable never sends a close frame. */
const HEARTBEAT_MS = 15_000
/** Close code for "this board is gone" — inside the 4000-4999 app range. */
const BOARD_GONE = 4004
const SAVE_DEBOUNCE_MS = 1500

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
  members: Map<WebSocket, Member>
  saveTimer?: NodeJS.Timeout
  dirty: boolean
}

interface BoardDoc {
  elements: CanvasElement[] | null
  comments: CommentThread[]
  template?: string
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
            // Kept so a board nobody has opened yet still knows what it was
            // created from, even after an empty save.
            ...(room.template ? { template: room.template } : {}),
          } as never,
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
      members: new Map(),
      dirty: false,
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
          const { cursor, selection, tool } = msg.presence ?? {}
          member.peer = {
            ...member.peer,
            cursor: cursor ?? null,
            selection: Array.isArray(selection) ? selection : [],
            tool: tool ?? member.peer.tool,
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

        case 'comments':
          if (!canComment(member.role)) return send(socket, { t: 'denied', reason: 'no_comments' })
          room.comments = msg.comments
          scheduleSave(room)
          broadcast(room, { t: 'comments', from: peer.id, comments: msg.comments }, socket)
          break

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
    for (const room of rooms.values()) clearTimeout(room.saveTimer)
    await Promise.all([...rooms.values()].map(flush))
  }

  return { shutdown }
}
