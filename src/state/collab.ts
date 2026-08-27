/* ------------------------------------------------------------------ *
 * Live collaboration client.
 *
 * Connects to the sync server for one board over a WebSocket on the same
 * origin the page was served from. The session cookie rides the upgrade, so
 * there is no token to attach here; a socket that is refused never opens at
 * all, and the refusal is diagnosed below rather than retried forever.
 *
 * Document changes go out as element-level deltas; presence is throttled
 * separately so cursors stay smooth without flooding the channel. Presence
 * carries only cursor, selection and tool — name, colour and role come back
 * from the server, which is the only party that gets to decide them.
 * ------------------------------------------------------------------ */

import { uid } from '../lib/id'
import { api, ApiError } from '../lib/api'
import { currentPath, navigate } from '../lib/router'
import type { CanvasElement, Point } from '../types'
import {
  applyDelta,
  computeDelta,
  snapshotOf,
  SYNC_PATH,
  type ClientMessage,
  type ServerMessage,
} from './protocol'
import { clearSnapshot } from './persist'
import { buildTemplate } from './templates'
import { useStore } from './store'

const PRESENCE_HZ = 24
const OPS_DEBOUNCE = 60
const RECONNECT_MIN = 600
const RECONNECT_MAX = 8000
/** The server's close code for a board that has just been deleted. */
const BOARD_GONE = 4004

/** Set while applying a remote change, so the echo never bounces back. */
let applyingRemote = false
export const isApplyingRemote = () => applyingRemote

/** Last state we know the server has, for diffing the next outgoing delta. */
let synced = new Map<string, CanvasElement>()
let syncedComments: unknown = null
let syncedName: string | null = null

/** Lets a rename re-handshake, since the peer name is stamped at upgrade. */
let restart: (() => void) | null = null
export const reconnectCollaboration = () => restart?.()

export function startCollaboration(boardId: string): () => void {
  let socket: WebSocket | null = null
  let closed = false
  let retryDelay = RECONNECT_MIN
  let reconnectTimer: number | undefined
  let opsTimer: number | undefined
  let presenceTimer: number | undefined
  let lastPresence = 0
  /**
   * Whether *this attempt* got as far as an open socket. Per-attempt, not
   * per-session: the fifteen-minute access cookie expires mid-session, so a
   * reconnect can be refused long after the first one succeeded, and that is
   * exactly the case worth diagnosing rather than backing off from.
   */
  let opened = false
  /** The camera is framed on arrival only — a reconnect must not move it. */
  let framed = false

  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${SYNC_PATH}?board=${encodeURIComponent(boardId)}`

  const send = (msg: ClientMessage) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg))
  }

  const applyRemote = (fn: () => void) => {
    applyingRemote = true
    try {
      fn()
    } finally {
      applyingRemote = false
    }
    // The server now matches what we hold, so the next diff starts from here.
    synced = snapshotOf(useStore.getState().elements)
    syncedComments = useStore.getState().comments
  }

  /**
   * A socket that never opened was refused at the upgrade, and retrying will
   * be refused identically. Asking the API why also refreshes an access
   * cookie that merely expired, which is the common case after a long idle.
   */
  const diagnose = async (): Promise<'retry' | 'stop'> => {
    try {
      await api(`/api/boards/${boardId}`)
      return 'retry'
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        navigate(`/login?next=${encodeURIComponent(currentPath())}`, { replace: true })
        return 'stop'
      }
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
        navigate('/?error=bad_link', { replace: true })
        return 'stop'
      }
      return 'retry'
    }
  }

  const connect = () => {
    if (closed) return
    useStore.getState().setConnection('connecting')
    opened = false
    socket = new WebSocket(url)

    socket.onopen = () => {
      opened = true
      retryDelay = RECONNECT_MIN
      useStore.getState().setConnection('online')
      // No hello: the server already knows who we are from the cookie and
      // sends `init` unprompted.
    }

    socket.onmessage = (event) => {
      let msg: ServerMessage
      try {
        msg = JSON.parse(event.data as string) as ServerMessage
      } catch {
        return
      }
      const store = useStore.getState()

      switch (msg.t) {
        case 'init': {
          // Identity and role are the server's answer, not a local guess.
          useStore.setState({
            me: msg.self,
            role: msg.role,
            boardId: msg.boardId,
            boardName: msg.boardName,
            peers: {},
          })
          syncedName = msg.boardName
          for (const peer of msg.peers) store.upsertPeer(peer)

          if (msg.elements) {
            applyRemote(() =>
              useStore.setState({ elements: msg.elements!, comments: msg.comments }),
            )
          } else {
            // A board created from a template has no document yet. Seeding
            // is a write, so a viewer waits for someone who can.
            const seed = useStore.getState().canEdit()
              ? buildTemplate(msg.template ?? 'demo')
              : { elements: [], comments: [] }
            applyRemote(() =>
              useStore.setState({ elements: seed.elements, comments: seed.comments }),
            )
            if (seed.elements.length) {
              send({ t: 'full', elements: seed.elements, comments: seed.comments })
            }
          }
          if (!framed) {
            framed = true
            requestAnimationFrame(() => useStore.getState().zoomToFit(undefined, 180))
          }
          break
        }

        case 'joined':
        case 'presence':
          if (msg.peer.id !== useStore.getState().me.id) {
            store.upsertPeer({ ...msg.peer, lastSeen: Date.now() })
          }
          break

        case 'ops':
          applyRemote(() =>
            useStore.setState((s) => ({ elements: applyDelta(s.elements, msg.delta) })),
          )
          break

        case 'comments':
          applyRemote(() => useStore.setState({ comments: msg.comments }))
          break

        case 'rename':
          // Recorded as synced first, so echoing it into the store does not
          // bounce straight back out as a rename of our own.
          syncedName = msg.name
          useStore.setState({ boardName: msg.name })
          break

        case 'full':
          applyRemote(() => useStore.setState({ elements: msg.elements, comments: msg.comments }))
          break

        case 'left':
          store.removePeer(msg.id)
          break

        case 'denied':
          // The UI already greys these actions out, so reaching this means the
          // local idea of the role is stale. Say so — and resync, because the
          // rejected change is still sitting in the local document and would
          // otherwise linger as something only this person can see. A
          // reconnect is the cheapest honest way to get the real board back.
          useStore.getState().setDenied(msg.reason)
          restart?.()
          break
      }
    }

    const retry = (event?: CloseEvent) => {
      const wasRefused = !opened
      socket = null
      if (closed) return

      // The board was deleted underneath us. There is nothing to reconnect
      // to and nothing to save, so leave rather than back off.
      if (event?.code === BOARD_GONE) {
        closed = true
        clearSnapshot(boardId)
        navigate('/?error=deleted', { replace: true })
        return
      }

      useStore.getState().setConnection('offline')
      // Peers cannot be trusted once the link is down.
      useStore.setState({ peers: {} })

      const schedule = () => {
        reconnectTimer = window.setTimeout(connect, retryDelay)
        retryDelay = Math.min(retryDelay * 1.7, RECONNECT_MAX)
      }

      if (wasRefused) {
        void diagnose().then((verdict) => {
          if (!closed && verdict === 'retry') schedule()
        })
      } else {
        schedule()
      }
    }

    socket.onclose = (event) => retry(event)
    socket.onerror = () => socket?.close()
  }

  connect()

  /** A deliberate re-handshake. The close handler reconnects as usual. */
  restart = () => socket?.close()

  /* ----------------------------- outbound ----------------------------- */

  const unsubPresence = useStore.subscribe((state, prev) => {
    if (state.me === prev.me) return
    const now = Date.now()
    if (now - lastPresence < 1000 / PRESENCE_HZ) return
    lastPresence = now
    send({
      t: 'presence',
      presence: { cursor: state.me.cursor, selection: state.me.selection, tool: state.me.tool },
    })
  })

  const unsubDoc = useStore.subscribe((state, prev) => {
    if (applyingRemote) return
    if (state.elements !== prev.elements) {
      window.clearTimeout(opsTimer)
      opsTimer = window.setTimeout(() => {
        const elements = useStore.getState().elements
        const delta = computeDelta(synced, elements)
        if (delta) {
          send({ t: 'ops', delta })
          synced = snapshotOf(elements)
        }
      }, OPS_DEBOUNCE)
    }
    if (state.comments !== prev.comments && state.comments !== syncedComments) {
      syncedComments = state.comments
      send({ t: 'comments', comments: state.comments })
    }
    if (state.boardName !== prev.boardName && state.boardName !== syncedName) {
      syncedName = state.boardName
      send({ t: 'rename', name: state.boardName })
    }
  })

  // Keep-alive: a heartbeat also tells peers we are still here after an idle spell.
  presenceTimer = window.setInterval(() => {
    const me = useStore.getState().me
    send({ t: 'presence', presence: { cursor: me.cursor, selection: me.selection, tool: me.tool } })
    // Safety net for a peer whose socket died without a clean close.
    useStore.getState().prunePeers()
  }, 5000)

  return () => {
    closed = true
    restart = null
    unsubPresence()
    unsubDoc()
    window.clearTimeout(reconnectTimer)
    window.clearTimeout(opsTimer)
    window.clearInterval(presenceTimer)
    socket?.close()
    // A fresh board must not diff against the last one's snapshot.
    synced = new Map()
    syncedComments = null
    syncedName = null
  }
}

/** Broadcast our own cursor position. Called from the pointer loop. */
export function publishCursor(cursor: Point | null) {
  const { me, setMe } = useStore.getState()
  if (
    (cursor === null && me.cursor === null) ||
    (cursor &&
      me.cursor &&
      Math.abs(cursor.x - me.cursor.x) < 0.6 &&
      Math.abs(cursor.y - me.cursor.y) < 0.6)
  ) {
    return
  }
  setMe({ cursor, lastSeen: Date.now() })
}

export const newThreadId = () => uid('thread')
