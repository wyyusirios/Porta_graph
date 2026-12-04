import { randomUUID } from 'node:crypto'
import { getProject } from './project.service.js'
import { projectRepository } from '../repositories/project.repository.js'
import { runAnalysis } from './analysis.service.js'
import { HttpError } from '../http/http-error.js'

const queue = [], jobs = new Map()
const progress = new Map()
const reruns = new Set()
const controllers = new Map()
let active = 0
export function enqueueAnalysis(user, projectId, { repositoryChanged = false, mode = 'STANDARD' } = {}) {
  const details = getProject(user, projectId)
  if (!details.project.repositories?.length) throw new HttpError(409, 'Подключите репозиторий.')
  if (jobs.has(projectId)) { if (repositoryChanged) reruns.add(projectId); return details }
  if (queue.length >= 20) throw new HttpError(429, 'Очередь проверок заполнена. Повторите позже.')
  const job = { id: randomUUID(), processId: process.pid, status: 'queued', stage: 'queued', message: 'Ожидает проверки', startedAt: Date.now(), repositories: [] }
  details.project.analysisJob = job
  progress.set(projectId, job)
  projectRepository.save(details.project)
  const controller = new AbortController(); controllers.set(projectId,controller)
  jobs.set(projectId, job.id); queue.push({ user, projectId, job, controller, mode })
  setImmediate(drain)
  return details
}
export function cancelAnalysis(user, projectId) {
  const details = getProject(user,projectId)
  const controller = controllers.get(projectId)
  if (!controller) throw new HttpError(409,'Активная задача не найдена.')
  controller.abort()
  reruns.delete(projectId)
  const queued = queue.findIndex(task => task.projectId === projectId)
  if (queued >= 0) { queue.splice(queued,1); jobs.delete(projectId); controllers.delete(projectId) }
  save(user,projectId,details.project.analysisJob.id,{status:'cancelled',stage:'cancelled',message:'Анализ отменён пользователем',completedAt:Date.now()})
  if (queued >= 0) progress.delete(projectId)
  return getProject(user,projectId)
}
function save(user, projectId, id, update) {
  const project = projectRepository.findByOwnerAndId(user.id, projectId)
  if (!project || project.analysisJob?.id !== id) return
  const previous = progress.get(projectId) ?? project.analysisJob
  const next = { ...previous, ...update }
  progress.set(projectId, next)
  // Keep high-frequency progress in memory rather than rewriting the full JSON database.
  if (update.status === 'running' && previous.status === 'running' && next.stage === previous.stage) return
  project.analysisJob = next
  projectRepository.save(project)
}
export function getAnalysisStatus(user, projectId) {
  const { project } = getProject(user, projectId)
  const job = progress.get(projectId) ?? project.analysisJob ?? null
  if (!job) return { analysisJob: null }
  const { processId, ...visible } = job
  return { analysisJob: { ...visible, status: ['queued','running'].includes(job.status) && processId !== process.pid ? 'interrupted' : job.status, repositories: (job.repositories ?? []).map(({ pythonAnalysis, ...repo }) => ({ ...repo, steps: (repo.steps ?? []).map(({ output, cases, ...step }) => step) })) } }
}
function drain() {
  while (active < 2 && queue.length) {
    const { user, projectId, job, controller, mode } = queue.shift(); active++
    save(user, projectId, job.id, { status: 'running', message: 'Подготовка анализа' })
    runAnalysis(user, projectId, { signal: controller.signal, mode, onProgress: update => { if (!controller.signal.aborted) save(user, projectId, job.id, { ...update, status: 'running' }) } })
      .then(() => save(user, projectId, job.id, { status: 'completed', stage: 'completed', message: 'Проверки завершены', completedAt: Date.now() }))
      .catch(error => save(user, projectId, job.id, { status: controller.signal.aborted ? 'cancelled' : 'failed', message: controller.signal.aborted ? 'Анализ отменён пользователем' : error instanceof HttpError ? error.message : 'Не удалось завершить анализ.', completedAt: Date.now() }))
      .finally(() => {
        active--; jobs.delete(projectId); progress.delete(projectId); controllers.delete(projectId)
        if (reruns.delete(projectId)) { try { enqueueAnalysis(user, projectId) } catch {} }
        drain()
      })
  }
}
