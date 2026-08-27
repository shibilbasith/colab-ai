/* ------------------------------------------------------------------ *
 * One-shot import of the pre-accounts board.
 *
 * Before boards had owners, the room lived in .colab-board.json at the repo
 * root. This lifts that file into a real board belonging to an account:
 *
 *   npx tsx --env-file=.env scripts/import-legacy-board.ts you@example.com
 *
 * Safe to skip entirely — nothing reads the file any more.
 * ------------------------------------------------------------------ */

import { readFileSync } from 'node:fs'
import { Role } from '@prisma/client'
import { db } from '../server/db'
import { newShareToken } from '../server/boards/membership'

const FILE = '.colab-board.json'

async function main() {
  const email = process.argv[2]?.trim().toLowerCase()
  if (!email) {
    console.error('Usage: tsx --env-file=.env scripts/import-legacy-board.ts <owner-email>')
    process.exit(1)
  }

  const owner = await db.user.findUnique({ where: { email } })
  if (!owner) {
    console.error(`No account for ${email}. Sign up in the app first, then run this.`)
    process.exit(1)
  }

  let doc: { elements?: unknown; comments?: unknown }
  try {
    doc = JSON.parse(readFileSync(FILE, 'utf8'))
  } catch {
    console.error(`Could not read ${FILE}. Nothing to import.`)
    process.exit(1)
  }

  if (!Array.isArray(doc.elements) || doc.elements.length === 0) {
    console.error(`${FILE} holds no elements. Nothing to import.`)
    process.exit(1)
  }

  const board = await db.board.create({
    data: {
      name: 'Imported board',
      ownerId: owner.id,
      doc: { elements: doc.elements, comments: Array.isArray(doc.comments) ? doc.comments : [] },
      shareToken: newShareToken(),
      members: { create: { userId: owner.id, role: Role.owner } },
    },
  })

  console.log(`Imported ${doc.elements.length} elements into /b/${board.id}`)
  await db.$disconnect()
}

void main()
