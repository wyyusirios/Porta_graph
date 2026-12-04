import { randomUUID } from 'node:crypto'
import { HttpError } from '../http/http-error.js'
import { userRepository } from '../repositories/user.repository.js'
import { hashPassword, matchesPassword } from '../security/password.js'
import { demoAccounts } from '../config/demo.config.js'
import { demoEnabled } from '../config/analysis.config.js'

async function createUser(username, password) {
  const passwordFields = await hashPassword(password)
  if (userRepository.findByUsername(username)) throw new HttpError(409, 'Этот логин уже занят.')
  const user = { id: randomUUID(), username, ...passwordFields }
  userRepository.save(user)
  return user
}

export async function register({ username, password }) {
  if (demoAccounts.has(username) && !demoEnabled()) throw new HttpError(409, 'Этот логин зарезервирован для деморежима.')
  if (userRepository.findByUsername(username)) {
    throw new HttpError(409, 'Этот логин уже занят.')
  }
  return createUser(username, password)
}

export async function login({ username, password }) {
  const user = userRepository.findByUsername(username)
  if ((demoAccounts.has(username) && !demoEnabled()) || !user || password.length > 128 || !(await matchesPassword(user, password))) {
    throw new HttpError(401, 'Неверный логин или пароль.')
  }
  return user
}

export async function ensureDemoUser(username, password) {
  const user = userRepository.findByUsername(username)
  if (!user) return createUser(username, password)

  return user
}
