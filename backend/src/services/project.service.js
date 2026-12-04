import { randomUUID } from 'node:crypto'
import { metadata, parseRepositoryUrl } from '../integrations/github.client.js'
import { demoAccounts } from '../config/demo.config.js'
import { HttpError } from '../http/http-error.js'
import { projectRepository } from '../repositories/project.repository.js'
import { snapshotRepository } from '../repositories/snapshot.repository.js'
import { demoEnabled } from '../config/analysis.config.js'

function projectDetails(user, project) {
  if (!project.kind) {
    const demo = demoAccounts.get(user.username)
    const candidates = projectRepository.listByOwner(user.id).filter((p) => p.name === demo?.projectName && !p.repositories?.length && !p.snapshot)
    const isDemo = !project.repositories?.length && !project.snapshot && demo && (demo.projectId === project.id || (demo.snapshot === 'shopflow' && candidates.length === 1 && candidates[0].id === project.id))
    project.kind = isDemo ? 'demo' : 'real'
    if (isDemo) project.demoSnapshotName = demo.snapshot
    projectRepository.save(project)
  }
  if (project.kind === 'demo' && !demoEnabled()) throw new HttpError(404, 'Проект не найден.')
  const snapshot = project.snapshot ?? (project.kind === 'demo' ? snapshotRepository.findByName(project.demoSnapshotName) : null)

  return { project, snapshot }
}

export function listProjects(user) {
  return projectRepository.listByOwner(user.id).map((project) => { try { return projectDetails(user, project) } catch (error) { if (error.status === 404) return null; throw error } }).filter(Boolean)
}

export function getProject(user, projectId) {
  const project = projectRepository.findByOwnerAndId(user.id, projectId)
  if (!project) throw new HttpError(404, 'Проект не найден.')
  return projectDetails(user, project)
}

export function createProject(user, name, id = randomUUID()) {
  const project = { id, ownerId: user.id, name, kind: 'real', repositories: [], runs: [], confirmed: [], lastAttempt: null }
  projectRepository.save(project)
  return projectDetails(user, project)
}

export function renameProject(user, projectId, name) {
  const details = getProject(user, projectId)
  details.project.name = name
  projectRepository.save(details.project)
  return details
}

export function deleteProject(user, projectId) {
  const { project } = getProject(user, projectId)
  project.deletedAt = Date.now()
  projectRepository.save(project)
}

export function ensureDemoProject(user, name, projectId) {
  const projects = projectRepository.listByOwner(user.id)
  const legacy = projects.filter((project) => project.name === name && !project.repositories?.length && !project.snapshot)
  if (demoAccounts.get(user.username)?.snapshot === 'shopflow' && legacy.length === 1) {
    legacy[0].kind = 'demo'; legacy[0].demoSnapshotName = 'shopflow'; projectRepository.save(legacy[0]); return
  }
  if (!projects.some((project) => project.id === projectId)) {
    const details = createProject(user, name, projectId)
    details.project.kind = 'demo'
    details.project.demoSnapshotName = demoAccounts.get(user.username).snapshot
    projectRepository.save(details.project)
  }
}

export async function connectRepository(user, projectId, url, single = false) {
  const current = getProject(user, projectId).project
  if (current.kind === 'demo') throw new HttpError(409, 'Демопроект нельзя подключить к GitHub. Создайте новый проект.')
  const parsed = parseRepositoryUrl(url)
  const canonicalName = `${parsed.owner}/${parsed.repo}`.toLowerCase()
  if (current.repositories?.some((entry) => entry.fullName.toLowerCase() === canonicalName)) return getProject(user, projectId)
  if ((current.repositories?.length ?? 0) >= 8) throw new HttpError(400, 'В одном проекте можно подключить до 8 репозиториев.')
  if (single && current.repositories?.length) throw new HttpError(409, 'Репозиторий уже выбран. Для другой ссылки создайте проект.')
  const repository = await metadata(url)
  // Re-read after the network request so concurrent connections are preserved.
  const details = getProject(user, projectId)
  const repositories = details.project.repositories ?? []
  if (repositories.some((entry) => entry.id === repository.id)) {
    return details
  }
  if (repositories.length >= 8) throw new HttpError(400, 'В одном проекте можно подключить до 8 репозиториев.')
  if (single && repositories.length) throw new HttpError(409, 'Репозиторий уже выбран. Для другой ссылки создайте проект.')
  details.project.repositories = [...repositories, repository]
  projectRepository.save(details.project)
  return details
}
