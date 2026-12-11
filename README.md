# Colab AI

**▶ Live demo:** [colab-ai-2112-ma19.onrender.com](https://colab-ai-2112-ma19.onrender.com)

A collaborative analytics, reporting and infinite-canvas workspace. Structured
business data and unstructured thinking live on the same surface: drop a revenue
report next to a hand-drawn arrow next to a sticky note, and talk about all three
in one thread.

## Getting started

You need Node 22+ and a PostgreSQL database — a local server, or a free
[Neon](https://neon.tech) project.

```bash
npm install
cp .env.example .env
```

Create the database and point `DATABASE_URL` at it:

```sql
CREATE DATABASE colab_ai;
```

Generate a signing secret for `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Then create the tables and start both halves of the app:

```bash
npm run db:migrate
npm run dev
```

`npm run dev` runs two processes: the API and collaboration server on `:3001`,
and Vite on `:5173`, which proxies `/api` and the sync socket to it. Open
**http://localhost:5173**, create an account, and make a board.

Sign in with Google as well by creating an OAuth client in the Google Cloud
Console (*Credentials → OAuth client ID → Web application*), registering
`http://localhost:5173/api/auth/google/callback` as an authorised redirect URI,
and putting the id and secret in `.env`. Without them the button simply is not
drawn and the password form is the only way in.

Subscriptions are optional in the same way — see [Plans and billing](#plans-and-billing).
With no Stripe keys everyone is on the Free plan, the limits below still apply,
and the upgrade card explains that payments are not configured.

---

## Deploying

The server is one long-lived process: it answers the API, holds the
collaboration sockets, and serves `dist/` itself. So it wants a container that
stays up, not a serverless function — and exactly one of them, because rooms
live in memory and two instances would fork any board that had a person on
each.

[`render.yaml`](render.yaml) describes that service for Render's free tier.
Point Render at the repository, and supply the values marked `sync: false`:

- `DATABASE_URL` — a hosted PostgreSQL, such as a free Neon project. Use the
  **direct** connection string (not the `-pooler` one), ending in
  `?sslmode=require`: `prisma migrate` needs a direct connection, and the
  server keeps its own pool anyway.
- `APP_ORIGIN` — the address people will open, with the scheme. This one value
  decides the Google callback URI, whether the session cookies are marked
  `secure`, and which cross-origin writes are allowed, so it has to be right.

The build runs `prisma migrate deploy`, so the schema arrives with the code.

Two things that will bite otherwise. Do not set `NODE_ENV` as a service
variable — the start script sets it, and setting it for the build as well makes
npm skip `vite` and `typescript`. And register
`APP_ORIGIN + /api/auth/google/callback` in the Google console, or sign-in
returns to an address Google will not redirect to.

## What it does

**Infinite canvas.** Pan, zoom and place anything anywhere on a subtle grid that
steps its density as you zoom. Blocks and ink share one coordinate space, one
z-order and one selection model.

**Whiteboarding.** Freehand pen with pressure-tapered ink, rectangles, ellipses,
diamonds, lines and arrows — with three sloppiness levels from ruler-clean to
loose hand-drawn. Select, move, resize, rotate, group, reorder, erase.

**Sticky notes.** Press `9`, click, type. Seven paper colours, sans or handwritten
type, resize with the text scaling to match.

**Analytics blocks.** KPI cards with sparklines and period-over-period deltas,
revenue summaries, tables, insight cards, and charts — gauge, donut, bar, grouped
bar, line and area. They are canvas objects, not dashboard tiles: put a chart
beside a sketch and connect them.

**Connectors that stay connected.** Arrows bind to blocks. Move a chart and its
arrows follow, recomputing from live geometry rather than remembering a stale
endpoint.

**Arrow flow.** Three routing styles — straight, curved, and elbow. An elbow
arrow is auto-routed: it picks the face of each shape to leave and enter by,
keeps its clearance, and re-forms its right angles whenever either end moves.
Select any arrow to get a grip on every point: drag an end to re-aim or re-bind
it, drag a midpoint to add a bend, or slide an elbow segment to shape the run
by hand.

**Collaboration.** Live cursors, presence avatars, per-element selection halos,
comment threads anchored to elements, activity history with restore, and
viewer / commenter / editor roles the server enforces. Share a board by handing
someone its link; they sign in and land in the room.

**Light, dark and system.** Pick one in the menu (top left) or press `⌥⇧D`.
`System` follows the OS and updates live when it changes; an explicit choice
overrides it and is remembered. The stored theme is stamped on `<html>` before
the first paint, so there is no white flash on load.

**AI command bar.** Describe what you want in the box at the bottom (`⌘/`):

> Show a report of our monthly recurring revenue for Q1 2024
> Create a chart comparing Q1 and Q2
> Summarise the important insights from this canvas
> Create sticky notes from: pricing, onboarding, churn risk
> Organise these items into groups

---

## How collaboration works

Every board belongs to whoever made it and is reachable at `/b/<id>`. To bring
someone in, copy the link from the Share panel and send it. Opening it signs
them in if they are not already, adds them as a member at whatever role the
link grants, and drops them into the room. Rotating the link revokes every copy
handed out so far without changing the URL the existing members bookmarked.

- **Nobody signed out ever sees a board.** The sync socket authenticates on the
  HTTP upgrade, from the same session cookie the API uses, and a socket that
  fails that check is refused before the handshake rather than closed after it.
- **Identity comes from the server.** The peer that appears in the room — name,
  colour, role — is built from the account row. A client says only where its
  cursor is and what it has selected; it cannot rename itself into someone else
  or hand itself edit rights.
- **Roles are enforced on the server.** `canEdit()` in the browser greys out a
  button; the check that matters runs in `server/sync/server.ts`, which drops
  writes from a viewer whatever the client believes.
- **Element-level deltas, not snapshots.** Only what changed goes on the wire,
  with z-order as a plain id list. Two people editing different blocks at the
  same moment do not overwrite each other.
- **The server holds the board.** It lives in memory per room and is written
  back to PostgreSQL on a debounce, plus a flush when the last person leaves and on
  shutdown. Someone joining late gets the room as it stands.
- **Dropouts are visible and survivable.** A pill in the header shows the link
  state and the client reconnects with backoff; the server pings every 15s and
  drops peers that stop answering, so a closed laptop does not leave a ghost
  cursor behind. A reconnection that is *refused* rather than dropped is
  diagnosed instead of retried forever — usually it just means the fifteen
  minute access token expired, and asking the API mints a new one.

Change your display name under **Your name** in the Share panel; it is stored
on the account, so it follows you to every board.

## The AI has two engines

With no API key, commands are handled by a real intent parser in
`src/ai/interpreter.ts` — it resolves metrics and periods against the dataset and
emits canvas operations. The command bar labels this `BUILT-IN`.

Set `ANTHROPIC_API_KEY` in `.env` and the same commands go to Claude instead.

The key stays server-side (`server/ai/routes.ts`); it is never shipped to the
browser, and the route requires a session — an open one would be an open
wallet. Replies are then labelled `CLAUDE`. If the call fails for any reason,
the command falls back to the built-in parser rather than doing nothing.

Claude is also what the Premium plan sells. Free accounts get a taster of ten
commands a month; once those are spent, `⌘/` opens a locked panel offering the
upgrade instead of a text box, and `POST /api/ai` answers `402` regardless of
what the browser thinks. A deployment with **no** key locks nothing — there is
nothing to sell there, and the built-in parser serves everybody as before.

---

## Plans and billing

Two plans, defined once in `server/billing/plans.ts` and read by both the
server that enforces them and the card that sells them, so the wall a person
hits and the promise they were shown cannot drift apart.

| | Free | Premium |
|---|---|---|
| Boards you own | 5 | unlimited |
| Collaborators per board | unlimited | unlimited |
| AI command bar | 10 commands a month, to try it | Claude, 1,000 commands a month |
| Templates, comments, presence, share links | yes | yes |

Boards **shared with you** never count against your own allowance — joining a
colleague's board costs the invitee nothing, which is what keeps the free tier
usable for the person being invited rather than only for the person inviting.

To take payments, create a Stripe product with a monthly and a yearly recurring
price and fill in `STRIPE_SECRET_KEY`, `STRIPE_PRICE_MONTHLY`,
`STRIPE_PRICE_YEARLY` and `STRIPE_WEBHOOK_SECRET` (see `.env.example`). In
development, forward deliveries to the local server:

```bash
stripe listen --forward-to localhost:3001/api/billing/webhook
```

**The webhook is the only thing that grants a plan.** The redirect back from
Checkout is a hint — a person who closes the tab at the wrong moment still gets
what they paid for, and a person who forges the redirect gets nothing. Every
delivery is verified against the raw request body, recorded by event id so a
Stripe retry cannot be applied twice, and projected onto a local `Subscription`
row that entitlement is then read from (`server/billing/entitlements.ts`).

A lapsed subscription drops the AI bar back to Free's ten commands a month and
stops new boards. It never touches
the boards already there: an account over the limit keeps every one of them and
simply cannot create the next.

---

## Theming without breaking collaboration

The document stores **canonical (light) colours and no theme at all**. A stroke
is `#1e1e1e` on disk and on the wire whichever mode you drew it in; the dark
value is resolved at render time. That is what lets one person work in dark mode
while a teammate works in light and both see the same board — otherwise a stroke
picked as "white" in dark mode would be invisible for everyone else.

Colours the app ships have hand-checked counterparts (`src/lib/theme.ts`).
Anything else — a hex typed in, or one the AI chose — falls through to a
perceptual mapping in OKLCH: greys flip across the lightness axis, hues are
lifted into the band that stays legible on a dark surface without glowing.

The chart ramp keeps the same slot order in both modes, so a series does not
change identity when the theme flips. Indigo, rose and violet already sit inside
the dark lightness band; only sky, emerald and amber are restepped. Both ramps
were checked with a palette validator rather than by eye — light clears every
gate, and dark clears lightness, chroma, normal-vision separation and 3:1
contrast, with CVD separation at ΔE 7.0. That last figure sits in the band that
is only acceptable alongside secondary encoding, which every chart here carries:
a legend whenever there are two or more series, direct labels on peaks and line
ends, and 2px surface gaps between adjacent marks.

---

## The one design decision worth knowing

**No engine can put a made-up number on the canvas.**

Canvas operations carry a *metric id* and a *period* — never a value. `"mrr"` and
`"Q1 2024"`, not `"$63,480"`. The browser resolves those against the warehouse in
`src/data/business.ts` and computes the figure itself. So the KPI card, the chart,
the insight bullets and the chat reply always agree, and a hallucinated revenue
figure is structurally impossible rather than merely unlikely.

The same op list is produced by both engines, so they are interchangeable.

---

## Architecture

```
src/
  types.ts              one element model; shapes paint on canvas, blocks are DOM
  state/
    store.ts            document, camera, selection, history, presence
    transient.ts        gesture-only state, kept out of history and sync
    collab.ts           WebSocket client: deltas out, remote changes in
    protocol.ts         wire format + delta apply/compute, shared with the server
    factories.ts        element constructors and defaults
    seed.ts             the starter board, computed from the warehouse
    persist.ts          debounced localStorage write-behind
  canvas/
    rough.ts            hand-drawn geometry: wobble, hachure, tapered ink
    render.ts           shape painting
    bindings.ts         arrow glue: binding, trimming, re-routing
    elbow.ts            orthogonal routing for elbow arrows
    ShapeCanvas.tsx     two ink layers, below and above the block layer
  interaction/
    geometry.ts         picking, handles, resize/rotate maths, snapping
    usePointer.ts       the gesture state machine
    useKeyboard.ts      shortcuts
  blocks/               DOM block renderers and inline editors
  charts/               SVG chart system
  ai/
    metrics.ts          metric registry + period parsing
    ops.ts              canvas operations and their executor
    interpreter.ts      built-in intent parser
    client.ts           dispatch: Claude route, else interpreter; holds the lock
  state/billing.ts      the plan, what is left of it, and the upgrade flow
  ui/billing/           pricing card, plan chip, the sidebar's usage meter
  lib/theme.ts          light/dark palettes, OKLCH fallback, preference storage
  ui/                   top bar, toolbar, style panel, panels, overlays
  ui/auth/AuthScreen    sign in and sign up
  ui/BoardList.tsx      the boards you own or have joined
  lib/router.ts         five routes, no dependency
  lib/api.ts            fetch wrapper; refreshes and replays on a 401
  state/auth.ts         the session, kept apart from the document
server/
  index.ts              Fastify: plugins, CSRF origin check, graceful stop
  env.ts                validated once at boot
  db.ts                 Prisma, through the node-postgres driver adapter
  auth/
    routes.ts           signup · login · refresh · logout · me
    google.ts           authorization-code flow, secret never leaves here
    tokens.ts           15-minute JWT, rotating opaque refresh, the cookies
    password.ts         argon2id, constant work on a missing account
    guard.ts            the boundary for HTTP routes
  boards/
    routes.ts           boards, members, the share link, /join/<token>
    membership.ts       the one answer to "may they?"
  billing/
    plans.ts            the two plans and what each is worth
    entitlements.ts     the one answer to "may they, on this plan?"
    stripe.ts           lazy client, price lookup, the raw-body declaration
    sync.ts             a Stripe subscription, projected onto our tables
    routes.ts           summary · checkout · portal · the signed webhook
  sync/server.ts        rooms per board, authed upgrade, PostgreSQL write-behind
  ai/routes.ts          the Messages API route, behind a session and a plan
  opsSchema.ts          the tool schema Claude fills in
prisma/
  schema.prisma         users · oauth accounts · sessions · boards · members
                        · subscriptions · webhook events · AI usage
```

Three decisions shape everything else:

**Hit testing is geometric, never DOM.** The block layer is `pointer-events: none`,
so a sticky note and a pencil stroke are picked by the same code against the same
z-order. Only live editors and chart hover targets opt back in.

**Ink renders twice.** DOM always paints above a canvas, so a single ink layer
would bury every annotation drawn over a chart. Splitting at the last block in
z-order gives both cases people actually create: geometry drawn before the cards
sits behind them; marks drawn afterwards sit on top.

**Sync diffs by reference.** The store replaces element objects rather than
mutating them, so computing what changed is an identity check per element — no
deep comparison, no version vectors, and no dirty flags to keep honest.

**The browser is never the authority on who you are.** Sessions are httpOnly
cookies, not tokens in JavaScript — partly for XSS, but mostly because a
browser cannot put an `Authorization` header on a WebSocket upgrade, and
cookie-borne auth is what lets the sync server turn an anonymous socket away
before it opens. Everything downstream follows from that: identity and role
are stamped from the database at the handshake, so the client has nothing left
to lie about.

---

## Keyboard

| | |
|---|---|
| `V` `R` `D` `O` `A` `L` `P` `T` `N` `B` | select · rectangle · rhombus · oval · arrow · line · draw · text · sticky · analytics |
| `H` `E` `F` `C` `I` | hand · eraser · frame · comment · image |
| `1`–`0` | the old number row, still bound to the same tools |
| `Q` | keep the current tool after use |
| `Space` drag · middle-drag | pan |
| `⌘`+scroll · pinch | zoom · two-finger scroll pans |
| `⌘Z` / `⌘⇧Z` | undo / redo |
| `⌘D` · `⌘C` `⌘V` · `⌘G` / `⌘⇧G` | duplicate · copy/paste · group / ungroup |
| `[` `]` (`⌘` for extremes) | send backward / bring forward |
| `⌘0` · `⇧1` · `⇧2` | 100% · zoom to fit · zoom to selection |
| `⌘/` | open the Ask AI panel |
| `'` | toggle the grid |
| `⌥⇧D` | switch between light and dark |
| double-click | edit a note, label a shape, or start text on empty canvas |

The bar itself only shows the tools people reach for constantly. The five shape
tools share one button that remembers the last shape used, and frames, images,
the eraser and the tool lock sit behind the `⋯` button — the letter keys above
still jump straight to any of them.

Hold `⇧` while drawing to constrain, while resizing to keep aspect, while
rotating to snap to 15°. Hold `⌥` to resize from the centre, or to drag off a
copy. Drag near another block's edge or centre to snap, `⌘` to suppress it.
