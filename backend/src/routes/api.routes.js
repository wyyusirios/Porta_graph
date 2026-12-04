import { analysisController } from '../controllers/analysis.controller.js'
import { authController } from '../controllers/auth.controller.js'
import { projectController } from '../controllers/project.controller.js'

const staticRoutes = new Map([
  ['POST /api/register', { handler: authController.register, public: true, parseBody: true }],
  ['POST /api/login', { handler: authController.login, public: true, parseBody: true }],
  ['POST /api/logout', { handler: authController.logout, public: true }],
  ['GET /api/session', { handler: authController.getSession, public: true }],
  ['GET /api/projects', { handler: projectController.list }],
  ['POST /api/projects', { handler: projectController.create, parseBody: true }],
])

const projectRoutes = new Map([
  ['POST cancel', { handler: analysisController.cancel, parseBody: true }],
  ['POST ai', { handler: analysisController.ai, parseBody: true }],
  ['POST assistant', { handler: analysisController.ask, parseBody: true }],
  ['GET analysis', { handler: analysisController.status }],
  ['POST rename', { handler: projectController.rename, parseBody: true }],
  ['POST delete', { handler: projectController.delete, parseBody: true }],
  ['POST repository', { handler: projectController.connect, parseBody: true }],
  ['POST repositories', { handler: projectController.connect, parseBody: true }],
  ['GET ', { handler: projectController.get }],
  ['POST analysis', { handler: analysisController.run, parseBody: true }],
  ['POST confirmations', { handler: analysisController.confirm, parseBody: true }],
])

export function matchRoute(method, pathname) {
  const staticRoute = staticRoutes.get(`${method} ${pathname}`)
  if (staticRoute) return staticRoute

  const match = pathname.match(/^\/api\/projects\/([a-f0-9-]+)(?:\/(analysis|confirmations|repositories|repository|rename|delete|ai|assistant|cancel))?$/)
  if (!match) return null

  const [, projectId, action = ''] = match
  const route = projectRoutes.get(`${method} ${action}`)
  return route ? { ...route, params: { projectId, action } } : null
}
