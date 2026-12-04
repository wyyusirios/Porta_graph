import { loginInput, registrationInput, sessionDto } from '../dto/auth.dto.js'
import { readSessionCookie, sessionCookie } from '../http/session-cookie.js'
import { login, register } from '../services/auth.service.js'
import { endSession, getSessionUser, startSession } from '../services/session.service.js'
import { demoAccounts } from '../config/demo.config.js'
import { demoEnabled } from '../config/analysis.config.js'

function signedIn(request, user, status) {
  const token = startSession(user.id, readSessionCookie(request))
  return {
    status,
    body: sessionDto(user),
    headers: { 'Set-Cookie': sessionCookie(token) },
  }
}

export const authController = {
  async register({ request, body }) {
    return signedIn(request, await register(registrationInput(body)), 201)
  },
  async login({ request, body }) {
    return signedIn(request, await login(loginInput(body)), 200)
  },
  getSession({ request }) {
    const user = getSessionUser(readSessionCookie(request))
    return { status: 200, body: sessionDto(user && (!demoAccounts.has(user.username) || demoEnabled()) ? user : null) }
  },
  logout({ request }) {
    endSession(readSessionCookie(request))
    return {
      status: 200,
      body: sessionDto(null),
      headers: { 'Set-Cookie': sessionCookie('', 0) },
    }
  },
}
