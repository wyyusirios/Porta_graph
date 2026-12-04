import { demoAccounts } from '../config/demo.config.js'
import { ensureDemoUser } from '../services/auth.service.js'
import { ensureDemoProject } from '../services/project.service.js'
import { demoEnabled } from '../config/analysis.config.js'

export async function seedDemoAccounts() {
  if (!demoEnabled()) return
  for (const [username, { password, projectName, projectId }] of demoAccounts) {
    const user = await ensureDemoUser(username, password)
    ensureDemoProject(user, projectName, projectId)
  }
}
