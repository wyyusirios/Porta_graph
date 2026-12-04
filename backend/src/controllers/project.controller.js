import { createProjectInput, projectDetailsDto, projectSummaryDto } from '../dto/project.dto.js'
import { connectRepository, createProject, getProject, listProjects, renameProject, deleteProject } from '../services/project.service.js'
import { enqueueAnalysis } from '../services/analysis-jobs.service.js'

export const projectController = {
  rename({ user, params, body }) {
    const { name } = createProjectInput(body)
    return { status: 200, body: projectDetailsDto(renameProject(user, params.projectId, name)) }
  },
  delete({ user, params }) {
    deleteProject(user, params.projectId)
    return { status: 200, body: { deleted: true } }
  },
  async connect({ user, params, body }) {
    const before = getProject(user, params.projectId).project.repositories?.length ?? 0
    const details = await connectRepository(user, params.projectId, body.url, params.action === 'repository')
    const started = process.env.ANALYSIS_AUTOSTART !== 'false' && details.project.repositories.length > before ? enqueueAnalysis(user, params.projectId, { repositoryChanged: true }) : details
    return { status: params.action === 'repository' ? 200 : 201, body: projectDetailsDto(started) }
  },
  list({ user }) {
    const projects = listProjects(user).map(projectSummaryDto)
    return { status: 200, body: { projects } }
  },
  create({ user, body }) {
    const { name } = createProjectInput(body)
    const project = projectSummaryDto(createProject(user, name))
    return { status: 201, body: { project } }
  },
  get({ user, params }) {
    return { status: 200, body: projectDetailsDto(getProject(user, params.projectId)) }
  },
}
