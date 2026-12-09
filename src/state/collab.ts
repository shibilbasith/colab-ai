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
import { merge3 } from '../lib/richtext'
import type { CanvasElement, DocBlock, Peer, Point } from '../types'
import {
  applyDelta,
  computeDelta,
  snapshotOf,
  SYNC_PATH,
  type ClientMessage,
  type DocDelta,
  type PresencePatch,
  type ServerMessage,
} from './protocol'
import { useDoc } from './doc'
import { clearSnapshot } from './persist'
import { setSessionSender, useSession } from './session'
import { setSourceSender, useSources } from './sources'
import { buildTemplate } from './templates'
import { runArrival } from './arrival'
import { useStore } from './store'
import { useTransient } from './transient'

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
/**
 * The document's equivalent of `synced`, kept per block rather than re-taken
 * wholesale after every remote change: someone is usually mid-sentence when
 * a peer's edit lands, and their unsent words must still go out.
 */
let syncedDoc = new Map<string, DocBlock>()
let applyingRemoteDoc = false
/** False until the first `init`; before that the local document is only the cache. */
let docLoaded = false

/**
 * Take the server's document on (re)connect. Anything written while the link
 * was down is replayed on top rather than thrown away, merged into any block
 * that someone else changed in the meantime.
 */
function receiveDocument(server: DocBlock[]) {
  const pending =
    docLoaded && useStore.getState().canEdit()
      ? computeDelta(syncedDoc, useDoc.getState().blocks)
      : null
  const base = syncedDoc
  syncedDoc = snapshotOf(server)
  docLoaded = true

  let blocks = server
  if (pending) {
    const onServer = new Map(server.map((b) => [b.id, b]))
    const upserts = pending.upserts.map((mine) => {
      const theirs = onServer.get(mine.id)
      const was = base.get(mine.id)
      return theirs && was ? { ...mine, html: merge3(was.html, mine.html, theirs.html) } : mine
    })
    blocks = applyDelta(server, { upserts, removes: pending.removes, order: pending.order })
  }

  applyingRemoteDoc = blocks === server
  try {
    useDoc.setState({ blocks })
  } finally {
    applyingRemoteDoc = false
  }
}

/**
 * Fold a peer's document change into ours. A block I have unsent edits in is
 * merged rather than overwritten, and stays marked as changed so the merged
 * text goes back out on the next tick.
 */
function applyDocDelta(delta: DocDelta) {
  const local = useDoc.getState().blocks
  const localById = new Map(local.map((b) => [b.id, b]))
  const upserts = delta.upserts.map((remote) => {
    const mine = localById.get(remote.id)
    const base = syncedDoc.get(remote.id)
    syncedDoc.set(remote.id, remote)
    if (!mine || !base || mine === base || mine.html === remote.html) return remote
    // Unsent local edit: keep both sides' words where they do not collide.
    return { ...remote, html: merge3(base.html, mine.html, remote.html), updatedAt: Date.now() }
  })
  for (const id of delta.removes) syncedDoc.delete(id)

  const blocks = applyDelta(local, { ...delta, upserts })
  // Re-key in the agreed order so the next diff only reports real moves.
  const next = new Map<string, DocBlock>()
  for (const id of delta.order) {
    const agreed = syncedDoc.get(id)
    if (agreed) next.set(id, agreed)
  }
  syncedDoc = next

  applyingRemoteDoc = true
  try {
    useDoc.setState({ blocks })
  } finally {
    applyingRemoteDoc = false
  }
}

const presenceOf = (me: Peer): PresencePatch => ({
  cursor: me.cursor,
  selection: me.selection,
  tool: me.tool,
  docBlock: me.docBlock ?? null,
  docCaret: me.docCaret ?? null,
  view: me.view ?? null,
})

/** Set while a socket is open. */
let summon: (() => boolean) | null = null
/** Ask everyone in the room to follow this view. False when offline. */
export const summonEveryone = () => summon?.() ?? false

/** Lets a rename re-handshake, since the peer name is stamped at upgrade. */
let restart: (() => void) | null = null
export const reconnectCollaboration = () => restart?.()

export function startCollaboration(boardId: string): () => void {
  let socket: WebSocket | null = null
  let closed = false
  let retryDelay = RECONNECT_MIN
  let reconnectTimer: number | undefined
  let opsTimer: number | undefined
  let docTimer: number | undefined
  let presenceTrail: number | undefined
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
            // Peer ids are per connection, so whoever we followed is gone.
            following: null,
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
          receiveDocument(msg.docBlocks ?? [])
          if (msg.facil) useSession.getState().receive(msg.facil)

          if (!framed) {
            framed = true
            // Opened from a search result: go to what was found instead.
            requestAnimationFrame(() => {
              if (!runArrival()) useStore.getState().zoomToFit(undefined, 180)
            })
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

        case 'docOps':
          applyDocDelta(msg.delta)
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

        case 'facil':
          useSession.getState().receive(msg.view)
          break

        case 'sourceRefreshed':
          useSources.getState().settle(msg.id)
          break

        case 'summon':
          if (msg.peerId !== useStore.getState().me.id) {
            store.setFollowing(msg.peerId)
            useTransient.getState().setNotice(`${msg.name} asked everyone to follow them — move the canvas to stop.`)
          }
          break

        case 'role':
          store.setRole(msg.role)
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

  // Intents go straight out: they are few, and each one is a person's click.
  setSessionSender((action) => {
    if (socket?.readyState !== WebSocket.OPEN) return false
    send({ t: 'facil', action })
    return true
  })

  setSourceSender((id) => {
    if (socket?.readyState !== WebSocket.OPEN) return false
    send({ t: 'refreshSource', id })
    return true
  })

  summon = () => {
    if (socket?.readyState !== WebSocket.OPEN) return false
    send({ t: 'summon' })
    return true
  }

  /** A deliberate re-handshake. The close handler reconnects as usual. */
  restart = () => socket?.close()

  /* ----------------------------- outbound ----------------------------- */

  const sendPresence = () => {
    lastPresence = Date.now()
    send({ t: 'presence', presence: presenceOf(useStore.getState().me) })
  }

  // What this canvas shows is presence too: it is what following us frames.
  // Rounded, so a sub-pixel settle does not spend a message.
  const publishView = () => {
    const { camera, viewport, me, setMe } = useStore.getState()
    const view = {
      x: Math.round(camera.x),
      y: Math.round(camera.y),
      w: Math.round(viewport.w / camera.zoom),
      h: Math.round(viewport.h / camera.zoom),
    }
    const was = me.view
    if (was && was.x === view.x && was.y === view.y && was.w === view.w && was.h === view.h) return
    setMe({ view })
  }
  publishView()
  const unsubView = useStore.subscribe((state, prev) => {
    if (state.camera !== prev.camera || state.viewport !== prev.viewport) publishView()
  })

  const unsubPresence = useStore.subscribe((state, prev) => {
    if (state.me === prev.me) return
    window.clearTimeout(presenceTrail)
    const wait = 1000 / PRESENCE_HZ - (Date.now() - lastPresence)
    // Throttled, with a trailing send: the last move — where a caret came to
    // rest — is the one that matters most.
    if (wait <= 0) sendPresence()
    else presenceTrail = window.setTimeout(sendPresence, wait)
  })

  const flushDoc = () => {
    const blocks = useDoc.getState().blocks
    const delta = computeDelta(syncedDoc, blocks)
    if (!delta) return
    send({ t: 'docOps', delta })
    // Only claim it synced if it actually left; otherwise the reconnect's
    // init replaces the document and the words are lost either way.
    if (socket?.readyState === WebSocket.OPEN) syncedDoc = snapshotOf(blocks)
  }

  const unsubDocBlocks = useDoc.subscribe((state, prev) => {
    if (applyingRemoteDoc || state.blocks === prev.blocks) return
    window.clearTimeout(docTimer)
    docTimer = window.setTimeout(flushDoc, OPS_DEBOUNCE)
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
    send({ t: 'presence', presence: presenceOf(useStore.getState().me) })
    // Safety net for a peer whose socket died without a clean close.
    useStore.getState().prunePeers()
  }, 5000)

  return () => {
    closed = true
    restart = null
    summon = null
    unsubView()
    setSessionSender(null)
    setSourceSender(null)
    useSession.getState().reset()
    unsubPresence()
    unsubDoc()
    unsubDocBlocks()
    window.clearTimeout(docTimer)
    window.clearTimeout(presenceTrail)
    window.clearTimeout(reconnectTimer)
    window.clearTimeout(opsTimer)
    window.clearInterval(presenceTimer)
    socket?.close()
    // A fresh board must not diff against the last one's snapshot.
    synced = new Map()
    syncedComments = null
    syncedName = null
    syncedDoc = new Map()
    docLoaded = false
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
