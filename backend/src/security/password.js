import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
const derive = promisify(scrypt)

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  return { salt, passwordHash: (await derive(password, salt, 64)).toString('hex') }
}

export async function matchesPassword(user, password) {
  const expected = Buffer.from(user.passwordHash, 'hex')
  const actual = await derive(password, user.salt, 64)
  return expected.length === actual.length && timingSafeEqual(actual, expected)
}
