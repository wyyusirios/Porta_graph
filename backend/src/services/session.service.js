import { createHash, randomBytes } from 'node:crypto'
import { sessionConfig } from '../config/server.config.js'
import { sessionRepository } from '../repositories/session.repository.js'
import { userRepository } from '../repositories/user.repository.js'

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex')
}

export function startSession(userId, previousToken) {
  const token = randomBytes(32).toString('hex')
  const now = Date.now()
  sessionRepository.replace({
    tokenHash: tokenHash(token),
    userId,
    expires: now + sessionConfig.maxAgeSeconds * 1000,
  }, previousToken ? tokenHash(previousToken) : null, now)
  return token
}

export function endSession(token) {
  if (token) sessionRepository.remove(tokenHash(token))
}

export function getSessionUser(token) {
  if (!token) return null
  const session = sessionRepository.findActive(tokenHash(token), Date.now())
  return session ? userRepository.findById(session.userId) : null
}
