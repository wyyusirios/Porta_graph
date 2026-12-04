import { readFile } from 'node:fs/promises'
import { aiConfiguration } from '../src/integrations/ai-config.js'
import { enrichWithAI } from '../src/integrations/ai.client.js'
import { validateSnapshot } from '../src/analysis/snapshot-validation.js'
const config = aiConfiguration()
if (config.error || !config.key) {
  console.error(config.error ?? 'Сначала задайте серверный API-ключ. Не передавайте его в аргументах команды.')
  process.exitCode = 1
} else if (!process.argv[2]) {
  console.error('Usage: node --env-file-if-exists=backend/.env backend/scripts/verify-ai.mjs <saved-snapshot.json>')
  process.exitCode = 1
} else {
  const snapshot = JSON.parse(await readFile(process.argv[2], 'utf8'))
  const result = validateSnapshot(await enrichWithAI(snapshot))
  console.log(JSON.stringify({ provider: result.meta.ai.provider, status: result.meta.ai.status, model: result.meta.ai.actualModel, reason: result.meta.ai.reason, assessedReports: result.reports.filter(r => r.riskAssessment?.origin === 'ai').length }, null, 2))
  if (result.meta.ai.status !== 'completed') process.exitCode = 1
}
