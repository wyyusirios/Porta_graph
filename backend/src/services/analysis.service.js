import { HttpError } from '../http/http-error.js'
import { randomUUID } from 'node:crypto'
import { projectRepository } from '../repositories/project.repository.js'
import { getProject } from './project.service.js'
import { loadRepository } from '../integrations/github-source.client.js'
import { analyzeSourcesAsync } from './source-analysis.js'
import { limits } from '../config/analysis.config.js'
import { enrichWithAI } from '../integrations/ai.client.js'
import { validateSnapshot } from '../analysis/snapshot-validation.js'
import { verifyRepository } from '../verification/runner.js'
import { attachVerification } from '../verification/report-adapters.js'
import { saveReportDocument } from '../analysis/report-document.js'
import { projectAI } from './project-ai.service.js'
import { normalizeReports } from '../analysis/report-model.js'
import { securityCoverage } from '../analysis/security-coverage.js'

const running = new Set()

export async function runAnalysis(user, projectId, { onProgress = () => {}, signal, mode = 'STANDARD' } = {}) {
  const details = getProject(user, projectId)
  const { project, snapshot } = details
  if (project.repositories?.length) {
    if (running.has(projectId)) throw new HttpError(409, 'Проверка уже выполняется. Дождитесь завершения.')
    if (running.size >= 2) throw new HttpError(429, 'Сейчас выполняются два анализа. Попробуйте позже.')
    if (project.repositories.length > 8) throw new HttpError(400, 'За один запуск поддерживается до 8 репозиториев.')
    running.add(projectId)
    const deadline = signal ? AbortSignal.any([signal, AbortSignal.timeout(1200000)]) : AbortSignal.timeout(1200000)
    const attemptTime = Date.now()
    try {
      const inputs = []
      onProgress({ stage: 'source', message: 'Загружаем файлы GitHub', repositories: [] })
      let bytesRemaining = limits.projectBytes
      for (const repository of project.repositories) {
        const input = await loadRepository(repository, { signal: deadline, byteBudget: Math.min(limits.totalBytes, bytesRemaining), onProgress: progress => onProgress({ stage: 'source', message: `Читаем исходники ${repository.fullName}`, fileProgress: progress, repositories: [] }) })
        inputs.push(input); bytesRemaining -= input.coverage.bytesRead
      }
      let result = await analyzeSourcesAsync(project.name, inputs, { signal: deadline, onProgress: progress => onProgress({ stage: 'parse', message: 'Проверяем исходники и строим зависимости', fileProgress: progress, repositories: [] }) })
      const verification = { id: randomUUID(), startedAt: Date.now(), repositories: [] }
      for (const input of inputs) {
        const index = verification.repositories.length
        const verified = await verifyRepository(input, { signal: deadline, securityOnly: mode === 'SECURITY', onProgress: (partial) => {
          const repositories = [...verification.repositories]; repositories[index] = partial
          onProgress({ stage: 'checks', message: `Проверяем ${input.repository.fullName}`, repositories })
        } })
        verification.repositories.push(verified)
      }
      verification.completedAt = Date.now()
      attachVerification(result, verification)
      result.securityCoverage = securityCoverage(result)
      if (verification.repositories.some(repo => repo.steps.some(step => ['unavailable', 'blocked', 'error', 'timeout', 'unsupported'].includes(step.status)))) result.meta.warnings.push('Не все проверки удалось выполнить; подробности доступны в разделе «Анализ».')
      onProgress({ stage: 'ai', message: 'Формируем рекомендации', repositories: verification.repositories })
      normalizeReports(result)
      if (mode === 'QUICK') result.meta.ai = { status: 'disabled', reason: 'Быстрый режим: выполнены программные проверки без запроса ИИ.' }
      else result = await projectAI(result, { signal: deadline, userId: user.id, projectId })
      result.meta.analysisMode = mode
      result.summary = `Изучено репозиториев: ${result.repositories.length}; прочитано файлов: ${result.meta.coverage.filesRead}. Уникальных замечаний: ${result.reports.length}${result.reports.some(r => ['critical','high'].includes(r.severity)) ? '; начните проверку с высокого и критического приоритета' : ''}. ${result.reports.length ? 'Проверьте доказательства и рекомендации в отчётах.' : 'В рамках выполненных проверок дополнительных замечаний не обнаружено.'} ${result.meta.warnings.length ? 'Некоторые проверки ограничены или не выполнены; причины указаны ниже.' : 'Вывод ограничен поддерживаемыми форматами и выполненными проверками.'}`
      deadline.throwIfAborted()
      const methodology = result.documents.find((doc) => doc.title === 'Методика и ограничения анализа')
      if (methodology) methodology.sections = [['Методика', result.sourceDescription], ['Commit и покрытие', JSON.stringify({ commit: result.meta.commitSha, coverage: result.meta.coverage }, null, 2)], ['AI', JSON.stringify(result.meta.ai, null, 2)]]
      if (Buffer.byteLength(JSON.stringify(result)) > limits.snapshotBytes) throw new HttpError(413, 'Результат анализа превысил лимит размера снимка. Предыдущий результат сохранён.')
      validateSnapshot(result)
      const current = getProject(user, projectId).project
      if (JSON.stringify(current.repositories) !== JSON.stringify(project.repositories)) throw new HttpError(409, 'Список репозиториев изменился. Повторите анализ.')
      current.snapshot = result
      current.confirmed = []
      current.lastAttempt = { time: attemptTime, status: 'completed', message: result.meta.ai.reason ?? 'Анализ завершён.' }
      current.runs.unshift({ id: Math.max(current.runs[0]?.id ?? 0, snapshot?.runs?.[0]?.id ?? 0) + 1, time: Date.now(),
        commitSha: result.meta.commitSha, mode: result.meta.ai.status === 'completed' ? 'static+ai' : 'static', status: result.meta.warnings.length || ['unavailable', 'invalid_response'].includes(result.meta.ai.status) ? 'completed_with_warnings' : 'completed', coverage: result.meta.coverage,
        summary: result.summary, ai: result.meta.ai, aiSummary: result.aiSummary ?? null, counts: { repositories: result.repositories.length, nodes: result.nodes.length, components: result.nodes.length, edges: result.edges.length, reports: result.reports.length }, commits: result.commits, verification, reports: result.reports })
      saveReportDocument(current,result,current.runs[0])
      current.runs = current.runs.slice(0, 10)
      projectRepository.save(current)
      return { project: current, snapshot: result }
    } catch (error) {
      const current = getProject(user, projectId).project
      current.lastAttempt = { time: attemptTime, status: 'failed', message: error instanceof HttpError ? error.message : 'Не удалось сформировать корректный результат анализа.' }
      projectRepository.save(current)
      if (error instanceof HttpError) throw error
      throw new HttpError(502, current.lastAttempt.message)
    } finally { running.delete(projectId) }
  }
  if (!snapshot?.replayable) {
    throw new HttpError(409, 'Новый запуск анализа недоступен.')
  }

  const previousId = project.runs[0]?.id ?? snapshot.runs[0].id
  project.runs.unshift({ id: previousId + 1, time: Date.now() })
  projectRepository.save(project)
  return details
}

export function confirmNode(user, projectId, nodeId) {
  const details = getProject(user, projectId)
  if (running.has(projectId)) throw new HttpError(409, 'Дождитесь завершения анализа перед подтверждением компонента.')
  const { project, snapshot } = details
  if (!snapshot?.nodes.some((node) => node.id === nodeId)) {
    throw new HttpError(400, 'Некорректный компонент.')
  }

  if (!project.confirmed.includes(nodeId)) {
    project.confirmed.push(nodeId)
    projectRepository.save(project)
  }
  return details
}
