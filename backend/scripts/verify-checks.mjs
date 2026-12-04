import { loadRepository } from '../src/integrations/github-source.client.js'
import { verifyRepository } from '../src/verification/runner.js'
import { analyzeSources } from '../src/services/source-analysis.js'
import { attachVerification } from '../src/verification/report-adapters.js'
import { validateSnapshot } from '../src/analysis/snapshot-validation.js'
import { writeFile, mkdir } from 'node:fs/promises'
const url = process.argv[2] || 'https://github.com/mdn/express-locallibrary-tutorial'
const input = await loadRepository({ url })
let previous = ''
const result = await verifyRepository(input, { onProgress: repo => {
  const state = repo.steps.map(s => `${s.tool}:${s.project ?? ''}:${s.status}`).join(' ')
  if (state !== previous) { console.log(state); previous = state }
} })
const snapshot = validateSnapshot(attachVerification(analyzeSources('Live check', [input]), { id: 'live-check', repositories: [result] }))
await mkdir(new URL('../bd/verification/', import.meta.url), { recursive: true })
await writeFile(new URL('../bd/verification/runner-live.json', import.meta.url), JSON.stringify(snapshot, null, 2))
console.log(JSON.stringify({ repository: result.repository, steps: result.steps.map(({ tool, status, tests, message, output }) => ({ tool, status, tests, message, output })), reports: snapshot.reports.length }, null, 2))
if (result.steps.some(s => ['error', 'unavailable', 'timeout'].includes(s.status))) process.exitCode = 1
