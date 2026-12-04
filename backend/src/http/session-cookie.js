import { sessionConfig } from '../config/server.config.js'

const pattern = new RegExp(`(?:^|;\\s*)${sessionConfig.cookieName}=([a-f0-9]{64})(?:;|$)`)

export function readSessionCookie(request) {
  return request.headers.cookie?.match(pattern)?.[1] ?? null
}

export function sessionCookie(token, maxAge = sessionConfig.maxAgeSeconds) {
  return `${sessionConfig.cookieName}=${token}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.COOKIE_SECURE === 'true' ? '; Secure' : ''}`
}
