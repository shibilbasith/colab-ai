/* A smoke test for the AI command bar's upstream, run outside the server so
 * auth, billing and the browser are not in the way:
 *   npx tsx --env-file=.env scripts/ai-smoke.ts
 * It proves the key, the model and the tool schema agree — nothing else. */

import { askOpenAi, openAiConfig } from '../server/ai/openai'

const CANVAS = `Board: "Q3 Review" — 2 elements.
- sticky note: "churn is creeping up in EMEA" at (120, 80)
- text: "Q3 planning" at (120, 20)`

const PROMPTS = [
  'Build me a revenue dashboard for 2024',
  'Compare MRR in Q1 2024 against Q2 2024',
  'Summarise what is on this canvas',
  'Turn these into sticky notes: hire two AEs, fix onboarding, ship SSO',
]

const config = openAiConfig()
if (!config) throw new Error('OPENAI_API_KEY is not set — check .env')
console.log(`model: ${config.model}  temp: ${config.temperature}  max_tokens: ${config.maxTokens}\n`)

let failures = 0
for (const prompt of PROMPTS) {
  process.stdout.write(`▸ ${prompt}\n`)
  try {
    const answer = await askOpenAi(config, prompt, CANVAS)
    const kinds = answer.ops.map((o) => {
      const op = o as Record<string, unknown>
      return op.op === 'create' ? `create:${op.kind}` : String(op.op)
    })
    console.log(`  reply: ${answer.reply}`)
    console.log(`  ${answer.ops.length} ops → ${kinds.join(', ') || '(none)'}`)
    if (!answer.ops.length) { console.log('  FAIL: no ops'); failures++ }
  } catch (error) {
    console.log(`  FAIL: ${(error as Error).message}`)
    failures++
  }
  console.log()
}

console.log(failures ? `${failures}/${PROMPTS.length} failed` : `all ${PROMPTS.length} passed`)
process.exit(failures ? 1 : 0)
