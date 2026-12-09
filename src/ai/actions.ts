/* ------------------------------------------------------------------ *
 * AI on the selection.
 *
 * One-click asks about whatever is selected: sort these notes into themes,
 * draw this as a flowchart, write these up in the document. Each is a
 * prompt the command bar could have been sent by hand — the point is that
 * nobody has to know the phrasing, and that only the ones that make sense
 * for what is selected are offered.
 *
 * They run through the same door and the same bar as a typed command, so
 * the reply, the busy state and the Premium gate are all the bar's.
 * ------------------------------------------------------------------ */

import { blocksFromText } from '../doc/blockTypes'
import { uid } from '../lib/id'
import { useDoc } from '../state/doc'
import { useStore } from '../state/store'
import { useTransient } from '../state/transient'
import type { CanvasElement } from '../types'
import { elementText, runCommand, runWriting } from './client'
import { withAi } from './gate'
import { applyOps } from './ops'
import { planSkeleton } from './skeleton'

/* ------------------------------ the runner ------------------------------ */

/**
 * Send one command and put the answer on the board. The command bar's own
 * submit, shared so a menu action leaves the same trail in the transcript.
 */
export async function runAiCommand(prompt: string, { requireModel = false } = {}): Promise<void> {
  const s = useStore.getState()
  if (s.aiBusy) return

  s.pushAiMessage({ id: uid('m'), role: 'user', text: prompt, at: Date.now() })
  s.setAiBusy(true)

  // Claim the space the answer will fill, so the wait happens where it lands.
  const skeleton = s.aiLock ? null : planSkeleton(prompt)
  useTransient.getState().setAiSkeleton(skeleton)

  try {
    const result = await runCommand(prompt, { requireModel })
    useTransient.getState().setAiSkeleton(null)
    const before = useStore.getState().past.length
    const applied = applyOps(result.ops, `AI · ${prompt.slice(0, 40)}`, skeleton ?? undefined)
    const after = useStore.getState().past.length
    // Anything that touched the board waits for a keep or a discard.
    useTransient.getState().setAiReview(
      after > before
        ? { ids: applied.createdIds, before, after, summary: reviewSummary(applied.createdIds.length) }
        : null,
    )
    reply(result.reply, result.engine, applied.createdIds)
  } catch (error) {
    reply(`That did not go through: ${(error as Error).message}`, 'local')
  } finally {
    useTransient.getState().setAiSkeleton(null)
    useStore.getState().setAiBusy(false)
  }
}

const reviewSummary = (created: number) =>
  created ? `AI added ${created} item${created === 1 ? '' : 's'}` : 'AI changed the board'

function reply(text: string, engine: 'local' | 'claude' | 'openai', elementIds?: string[]) {
  useStore.getState().pushAiMessage({ id: uid('m'), role: 'assistant', text, at: Date.now(), engine, elementIds })
}

/* ------------------------------ the actions ----------------------------- */

export interface SelectionAction {
  id: string
  label: string
  run: () => void
}

/** Elements whose words are the point of them — what the writing asks read. */
const isWordy = (el: CanvasElement) =>
  (el.family === 'block' && (el.kind === 'sticky' || el.kind === 'text')) ||
  (el.family === 'shape' && !!el.label?.trim())

/** Open the bar so the reply has somewhere to land, then run the ask. */
const ask = (prompt: string, requireModel = true) => () =>
  withAi(() => {
    useTransient.getState().setAiOpen(true)
    void runAiCommand(prompt, { requireModel })
  })

/**
 * What can be asked of this selection. Empty when nothing selected has
 * anything to work with, so callers can leave the entry out altogether.
 */
export function selectionActions(picked: CanvasElement[]): SelectionAction[] {
  const wordy = picked.filter((el) => isWordy(el) && elementText(el).trim())
  const withText = picked.filter((el) => elementText(el).trim())
  const actions: SelectionAction[] = []

  if (wordy.length >= 3) {
    actions.push({
      id: 'cluster',
      label: 'Cluster into themes',
      run: ask('Cluster the selected items into themes.'),
    })
  }

  if (wordy.length >= 1) {
    actions.push({
      id: 'flowchart',
      label: 'Turn into a flowchart',
      run: ask(
        wordy.length === 1
          ? 'Turn the process described in the selected note into a flowchart.'
          : 'Turn the selected items into a flowchart, treating them as the steps of a process.',
      ),
    })
    actions.push({
      id: 'brainstorm',
      label: 'Brainstorm more like these',
      run: ask('Brainstorm five more sticky notes that build on the selected items.'),
    })
  }

  if (withText.length) {
    actions.push({
      id: 'insight',
      label: 'Summarise on the canvas',
      // The built-in interpreter has a real summary of its own, so this one
      // may fall back rather than fail.
      run: ask('Summarise the selected items into an insight block.', false),
    })
    actions.push({
      id: 'doc',
      label: 'Write up in the doc',
      run: () => withAi(() => void writeUpInDoc(withText)),
    })
  }

  return actions
}

/* ------------------------------ into the doc ---------------------------- */

const WRITE_UP =
  'Write up the canvas items below for the document: a ### heading naming the topic, one short paragraph, the key points as bullets, and any action items as to-dos. Use only what the items say.'

/**
 * The selection, written up at the end of the document. The document pane
 * is opened if it was hidden — an answer written somewhere out of sight
 * would look like nothing happened.
 */
async function writeUpInDoc(picked: CanvasElement[]): Promise<void> {
  const s = useStore.getState()
  if (s.aiBusy) return

  const items = picked.map((el) => `- ${el.kind}: ${elementText(el).replace(/\s*\n\s*/g, ' / ')}`).join('\n')
  const doc = useDoc.getState()
  if (doc.view === 'canvas') doc.setView('both')

  useTransient.getState().setAiOpen(true)
  s.pushAiMessage({ id: uid('m'), role: 'user', text: 'Write up the selection in the doc', at: Date.now() })
  s.setAiBusy(true)

  try {
    const answer = await runWriting({
      prompt: WRITE_UP,
      title: s.boardName,
      document: `Canvas items:\n${items}`,
    })
    const blocks = useDoc.getState().blocks
    const made = useDoc.getState().insertBlocks(blocks[blocks.length - 1]?.id ?? null, blocksFromText(answer.text, { markdown: true }))
    const last = made[made.length - 1]
    if (last) useDoc.getState().requestFocus(last.id, 'end')
    reply(`Wrote up ${picked.length} item${picked.length > 1 ? 's' : ''} at the end of the doc.`, answer.engine)
  } catch (error) {
    reply(`That did not go through: ${(error as Error).message}`, 'local')
  } finally {
    useStore.getState().setAiBusy(false)
  }
}
