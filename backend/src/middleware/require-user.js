import { HttpError } from '../http/http-error.js'
import { readSessionCookie } from '../http/session-cookie.js'
import { getSessionUser } from '../services/session.service.js'
import { demoAccounts } from '../config/demo.config.js'
import { demoEnabled } from '../config/analysis.config.js'

export function requireUser(request) {
  const user = getSessionUser(readSessionCookie(request))
  if (!user || (!demoEnabled() && demoAccounts.has(user.username))) throw new HttpError(401, 'Войдите в аккаунт.')
  return user
}
