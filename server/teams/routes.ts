/* ------------------------------------------------------------------ *
 * Teams: the people, the invite link, the folders, and the Team plan.
 *
 * Who may do what, in one place:
 *   - any member: see the team, its people and folders; make, rename and
 *     remove folders; leave.
 *   - admins and the owner: the invite link, removing people, and paying.
 *   - the owner alone: naming admins, and deleting the team.
 *
 * Boards are not handled here — a board's team is one field on the board,
 * and board access is decided in boards/membership.ts like any other.
 * ------------------------------------------------------------------ */

import { TeamRole } from '@prisma/client'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { attachUser, requireUser } from '../auth/guard'
import { safeNext } from '../auth/google'
import { subscriptionPays, teamEntitlements, teamMemberDenial } from '../billing/entitlements'
import { TEAM, yearlySavingPercent } from '../billing/plans'
import { stripe, teamIntervals, teamPriceIdFor } from '../billing/stripe'
import { newShareToken, runsTeam, teamRoleOn } from '../boards/membership'
import { db } from '../db'
import { env } from '../env'
import { initialsOf } from '../users'

const nameBody = z.object({ name: z.string().trim().min(1).max(120) })
const patchBody = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  inviteEnabled: z.boolean().optional(),
})
const checkoutBody = z.object({ interval: z.enum(['month', 'year']).default('month') })

export async function teamRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireUser)
  const me = (req: { claims?: { sub: string } }) => req.claims!.sub

  /** My teams, with their folders — everything the home rail draws. */
  app.get('/api/teams', async (req) => {
    const rows = await db.teamMember.findMany({
      where: { userId: me(req) },
      include: {
        team: {
          include: {
            folders: { orderBy: { name: 'asc' } },
            _count: { select: { members: true, boards: true } },
          },
        },
      },
      orderBy: { joinedAt: 'asc' },
    })
    return {
      teams: rows.map(({ team, role }) => ({
        id: team.id,
        name: team.name,
        role,
        plan: team.plan,
        members: team._count.members,
        boards: team._count.boards,
        folders: team.folders.map((f) => ({ id: f.id, name: f.name })),
      })),
    }
  })

  app.post('/api/teams', async (req, reply) => {
    const parsed = nameBody.safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input', message: 'Give the team a name.' })
    const team = await db.team.create({
      data: {
        name: parsed.data.name,
        inviteToken: newShareToken(),
        members: { create: { userId: me(req), role: TeamRole.owner } },
      },
    })
    return reply.code(201).send({ team: { id: team.id, name: team.name, role: TeamRole.owner } })
  })

  /** The team's page: people, the invite link for those who hand it out, and the plan. */
  app.get('/api/teams/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const role = await teamRoleOn(id, me(req))
    if (!role) return reply.code(404).send({ error: 'not_found' })

    const [team, entitlements] = await Promise.all([
      db.team.findUnique({
        where: { id },
        include: {
          members: { include: { user: true }, orderBy: { joinedAt: 'asc' } },
          subscription: true,
        },
      }),
      teamEntitlements(id),
    ])
    if (!team) return reply.code(404).send({ error: 'not_found' })
    const admin = runsTeam(role)

    return {
      team: {
        id: team.id,
        name: team.name,
        role,
        plan: entitlements.plan,
        limits: entitlements.limits,
        usage: { members: entitlements.members, boards: entitlements.boards },
        inviteUrl: admin && team.inviteEnabled ? `/team/join/${team.inviteToken}` : null,
        inviteEnabled: team.inviteEnabled,
        members: team.members.map((m) => ({
          id: m.user.id,
          name: m.user.name,
          email: admin ? m.user.email : null,
          color: m.user.color,
          initials: initialsOf(m.user.name),
          role: m.role,
        })),
        billing: {
          sold: teamIntervals(),
          price: TEAM.price,
          savingPercent: yearlySavingPercent(TEAM.price),
          features: TEAM.features,
          subscription: team.subscription && {
            status: team.subscription.status,
            interval: team.subscription.interval,
            seats: team.subscription.seats,
            currentPeriodEnd: team.subscription.currentPeriodEnd,
            cancelAtPeriodEnd: team.subscription.cancelAtPeriodEnd,
          },
        },
      },
    }
  })

  app.patch('/api/teams/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!runsTeam(await teamRoleOn(id, me(req)))) return reply.code(403).send({ error: 'forbidden' })
    const parsed = patchBody.safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' })
    const team = await db.team.update({ where: { id }, data: parsed.data })
    return { team: { id: team.id, name: team.name, inviteEnabled: team.inviteEnabled } }
  })

  /**
   * Delete a team. Its boards are not deleted with it: each goes back to the
   * person who made it, as a personal board. A team still being paid for
   * has to cancel first, so nobody deletes their way out of an invoice they
   * then keep receiving.
   */
  app.delete('/api/teams/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    if ((await teamRoleOn(id, me(req))) !== TeamRole.owner) return reply.code(403).send({ error: 'forbidden' })
    const subscription = await db.teamSubscription.findUnique({ where: { teamId: id } })
    if (subscription && subscriptionPays(subscription) && !subscription.cancelAtPeriodEnd) {
      return reply.code(409).send({
        error: 'subscription_active',
        message: 'Cancel the Team plan in billing first — the team is still being paid for.',
      })
    }
    await db.team.delete({ where: { id } })
    return { ok: true }
  })

  app.post('/api/teams/:id/invite/rotate', async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!runsTeam(await teamRoleOn(id, me(req)))) return reply.code(403).send({ error: 'forbidden' })
    const team = await db.team.update({ where: { id }, data: { inviteToken: newShareToken() } })
    return { inviteUrl: `/team/join/${team.inviteToken}` }
  })

  /* ------------------------------- people ------------------------------- */

  /** Promote to admin or back — the owner's call alone. */
  app.patch('/api/teams/:id/members/:userId', async (req, reply) => {
    const { id, userId } = req.params as { id: string; userId: string }
    if ((await teamRoleOn(id, me(req))) !== TeamRole.owner) return reply.code(403).send({ error: 'forbidden' })
    if (userId === me(req)) return reply.code(400).send({ error: 'cannot_demote_owner' })
    const parsed = z.object({ role: z.enum([TeamRole.admin, TeamRole.member]) }).safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' })
    await db.teamMember.update({ where: { teamId_userId: { teamId: id, userId } }, data: { role: parsed.data.role } })
    return { ok: true }
  })

  /** Remove someone — or, with your own id, leave. */
  app.delete('/api/teams/:id/members/:userId', async (req, reply) => {
    const { id, userId } = req.params as { id: string; userId: string }
    const mine = await teamRoleOn(id, me(req))
    const theirs = await teamRoleOn(id, userId)
    if (!mine || !theirs) return reply.code(404).send({ error: 'not_found' })

    const leaving = userId === me(req)
    if (leaving && mine === TeamRole.owner) {
      return reply.code(400).send({ error: 'owner_cannot_leave', message: 'The owner cannot leave. Delete the team instead.' })
    }
    if (!leaving) {
      if (!runsTeam(mine)) return reply.code(403).send({ error: 'forbidden' })
      // Admins remove members; only the owner removes an admin; nobody removes the owner.
      if (theirs === TeamRole.owner || (theirs === TeamRole.admin && mine !== TeamRole.owner)) {
        return reply.code(403).send({ error: 'forbidden' })
      }
    }

    await db.teamMember.delete({ where: { teamId_userId: { teamId: id, userId } } })
    void syncSeats(app, id)
    return { ok: true }
  })

  /* ------------------------------- folders ------------------------------ */

  app.post('/api/teams/:id/folders', async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!(await teamRoleOn(id, me(req)))) return reply.code(404).send({ error: 'not_found' })
    const parsed = nameBody.safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input', message: 'Give the folder a name.' })
    const folder = await db.folder.create({ data: { teamId: id, name: parsed.data.name } })
    return reply.code(201).send({ folder: { id: folder.id, name: folder.name } })
  })

  app.patch('/api/folders/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const folder = await db.folder.findUnique({ where: { id } })
    if (!folder || !(await teamRoleOn(folder.teamId, me(req)))) return reply.code(404).send({ error: 'not_found' })
    const parsed = nameBody.safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' })
    await db.folder.update({ where: { id }, data: { name: parsed.data.name } })
    return { ok: true }
  })

  /** Removing a folder unfiles its boards; it never removes them. */
  app.delete('/api/folders/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const folder = await db.folder.findUnique({ where: { id } })
    if (!folder || !(await teamRoleOn(folder.teamId, me(req)))) return reply.code(404).send({ error: 'not_found' })
    await db.folder.delete({ where: { id } })
    return { ok: true }
  })

  /* ------------------------------- billing ------------------------------ */

  /** Checkout for the Team plan, one seat per current member. */
  app.post('/api/teams/:id/checkout', async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!runsTeam(await teamRoleOn(id, me(req)))) return reply.code(403).send({ error: 'forbidden' })
    const api = stripe()
    if (!api) return reply.code(503).send({ error: 'billing_unconfigured', message: 'Billing is not set up on this server.' })

    const parsed = checkoutBody.safeParse(req.body ?? {})
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' })
    const price = teamPriceIdFor(parsed.data.interval)
    if (!price) return reply.code(400).send({ error: 'interval_unavailable', message: 'The Team plan is not on sale for that interval.' })

    const [team, entitlements] = await Promise.all([db.team.findUnique({ where: { id } }), teamEntitlements(id)])
    if (!team) return reply.code(404).send({ error: 'not_found' })
    if (entitlements.plan === 'team') return reply.code(409).send({ error: 'already_subscribed' })

    try {
      const customer = await teamCustomer(api, team, me(req))
      const session = await api.checkout.sessions.create({
        mode: 'subscription',
        customer,
        line_items: [{ price, quantity: Math.max(1, entitlements.members) }],
        success_url: `${env.appOrigin}/?team=${team.id}&billing=success`,
        cancel_url: `${env.appOrigin}/?team=${team.id}&billing=cancelled`,
        // No client_reference_id: that field binds a customer to a *person*
        // in the webhook, and this customer is the team's.
        metadata: { teamId: team.id },
        subscription_data: { metadata: { teamId: team.id } },
        allow_promotion_codes: true,
      })
      if (!session.url) return reply.code(502).send({ error: 'checkout_failed' })
      return { url: session.url }
    } catch (error) {
      req.log.error({ err: error }, 'team checkout failed')
      return reply.code(502).send({ error: 'checkout_failed' })
    }
  })

  app.post('/api/teams/:id/portal', async (req, reply) => {
    const { id } = req.params as { id: string }
    if (!runsTeam(await teamRoleOn(id, me(req)))) return reply.code(403).send({ error: 'forbidden' })
    const api = stripe()
    if (!api) return reply.code(503).send({ error: 'billing_unconfigured' })
    const team = await db.team.findUnique({ where: { id } })
    if (!team?.stripeCustomerId) return reply.code(404).send({ error: 'no_customer' })
    try {
      const session = await api.billingPortal.sessions.create({
        customer: team.stripeCustomerId,
        return_url: `${env.appOrigin}/?team=${team.id}&billing=updated`,
      })
      return { url: session.url }
    } catch (error) {
      req.log.error({ err: error }, 'team portal failed')
      return reply.code(502).send({ error: 'portal_failed' })
    }
  })
}

/* ------------------------------------------------------------------ *
 * The invite link — outside the guard, so a signed-out person is sent
 * to sign in and brought straight back.
 * ------------------------------------------------------------------ */

export async function teamJoinRoute(app: FastifyInstance) {
  app.get('/team/join/:token', async (req, reply) => {
    const { token } = req.params as { token: string }
    const here = safeNext(`/team/join/${encodeURIComponent(token)}`)

    await attachUser(req)
    if (!req.claims) return reply.redirect(`/login?next=${encodeURIComponent(here)}`)

    const team = await db.team.findUnique({ where: { inviteToken: token } })
    if (!team) return reply.redirect('/?error=bad_link')
    if (await teamRoleOn(team.id, req.claims.sub)) return reply.redirect(`/?team=${team.id}`)
    if (!team.inviteEnabled) return reply.redirect('/?error=link_disabled')

    // A free team that is full says so, rather than quietly overfilling.
    if (teamMemberDenial(await teamEntitlements(team.id))) return reply.redirect('/?error=team_full')

    await db.teamMember.create({ data: { teamId: team.id, userId: req.claims.sub } })
    void syncSeats(app, team.id)
    return reply.redirect(`/?team=${team.id}`)
  })
}

/* ------------------------------------------------------------------ *
 * Keeping the bill in step with the head count.
 * ------------------------------------------------------------------ */

/**
 * Set the subscription's quantity to the number of members. Prorated, so a
 * person added mid-month is billed for the part of the month they had. A
 * failure is logged, not surfaced: the person has joined either way, and
 * the next change — or the dashboard — puts the count right.
 */
export async function syncSeats(app: FastifyInstance, teamId: string): Promise<void> {
  const api = stripe()
  if (!api) return
  try {
    const subscription = await db.teamSubscription.findUnique({ where: { teamId } })
    if (!subscription || !subscriptionPays(subscription)) return
    const seats = Math.max(1, await db.teamMember.count({ where: { teamId } }))
    if (seats === subscription.seats) return

    const live = await api.subscriptions.retrieve(subscription.stripeSubscriptionId)
    const item = live.items.data[0]
    if (!item) return
    await api.subscriptions.update(subscription.stripeSubscriptionId, {
      items: [{ id: item.id, quantity: seats }],
      proration_behavior: 'create_prorations',
    })
    await db.teamSubscription.update({ where: { teamId }, data: { seats } })
  } catch (error) {
    app.log.error({ err: error, teamId }, 'team seat sync failed')
  }
}

/** The team's own Stripe customer, created on the first checkout. */
async function teamCustomer(
  api: NonNullable<ReturnType<typeof stripe>>,
  team: { id: string; name: string; stripeCustomerId: string | null },
  buyerId: string,
): Promise<string> {
  if (team.stripeCustomerId) return team.stripeCustomerId
  const buyer = await db.user.findUnique({ where: { id: buyerId }, select: { email: true } })
  const customer = await api.customers.create({
    name: team.name,
    email: buyer?.email,
    metadata: { teamId: team.id },
  })
  await db.team.update({ where: { id: team.id }, data: { stripeCustomerId: customer.id } })
  return customer.id
}
