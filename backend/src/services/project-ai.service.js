import { createHash } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { enrichWithAI } from '../integrations/ai.client.js'
import { aiConfiguration } from '../integrations/ai-config.js'
import { normalizeReports, reportingVersion } from '../analysis/report-model.js'
import { openJsonStore } from '../storage/json.store.js'
const cache = openJsonStore('ai-cache')
function readCache() { try { const records=cache.read(); return Array.isArray(records) ? records.filter(r=>r&&r.ai?.status==='completed') : [] } catch { return [] } }
let active = 0
export async function projectAI(snapshot, { userId, projectId, question, history = [], signal, aiOptions = {} } = {}) {
  const config = aiConfiguration(aiOptions)
  const scope = `${userId}:${projectId}`
  const key = createHash('sha256').update(JSON.stringify({ scope, version: reportingVersion + ':prompt9-paragraphs', rulesVersion: snapshot.meta?.securityRulesVersion ?? 'legacy', provider: config.provider, model: config.model, credential: createHash('sha256').update(config.key).digest('hex'), commits: snapshot.commits, files: snapshot.sourceFiles, reports: snapshot.reports.map(({runId,createdAt,updatedAt,aiExplanation,riskAssessment,sources,...r}) => r), graph: snapshot.edges, checks: snapshot.verification?.repositories.map(r => ({ repository: r.repository, commit: r.commit, steps: r.steps.map(s => ({tool:s.tool,project:s.project,status:s.status,tests:s.tests,findings:s.findings,cases:s.cases?.map(({durationMs,...c}) => c)})) })), question, history })).digest('hex')
  const prior = readCache().find(r => r.id === key && r.scope === scope && Date.now() - r.time < 7 * 86400000)
  if (prior) {
    snapshot.meta.ai = { ...prior.ai, cacheHit: true, requestUsage: { total_tokens: 0 } }
    snapshot.aiSummary = prior.summary; snapshot.reports = prior.reports
    for (const n of snapshot.nodes) if (prior.descriptions[n.id]) n.aiDescription = prior.descriptions[n.id]
    return normalizeReports(snapshot)
  }
  while (active >= 2) await wait(100, undefined, { signal })
  active++
  try {
    const result = await enrichWithAI(snapshot, { ...aiOptions, question, history, signal })
    normalizeReports(result)
    if (result.meta.ai.status === 'completed') {
      const records = readCache().filter(r => r.id !== key).slice(-49)
      records.push({ id: key, scope, time: Date.now(), ai: result.meta.ai, summary: result.aiSummary, reports: result.reports, descriptions: Object.fromEntries(result.nodes.filter(n => n.aiDescription).map(n => [n.id,n.aiDescription])) })
      while (Buffer.byteLength(JSON.stringify(records)) > 8 * 1024 * 1024 && records.length > 1) records.shift()
      try { cache.write(records) } catch { result.meta.ai.cacheWarning = 'Кэш недоступен; ответ сохраняется в проекте.' }
    }
    return result
  } finally { active-- }
}
