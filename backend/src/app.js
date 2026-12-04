import { createServer } from 'node:http'
import { HttpError } from './http/http-error.js'
import { readJson, requireJson, sendJson } from './http/json.js'
import { requireUser } from './middleware/require-user.js'
import { matchRoute } from './routes/api.routes.js'
import { serveStatic } from './http/static-files.js'
const attempts = new Map()
// Behind a reverse proxy (Render, nginx) every request comes from the proxy's address,
// so the real client is the first entry of X-Forwarded-For. Only trusted when enabled.
function clientAddress(request) {
  if (process.env.TRUST_PROXY === 'true') {
    const forwarded = String(request.headers['x-forwarded-for'] ?? '').split(',')[0].trim()
    if (forwarded) return forwarded
  }
  return request.socket.remoteAddress
}
function limitRequest(request, pathname) {
  const authentication = /\/api\/(login|register)$/.test(pathname)
  if (request.method !== 'POST' || (!authentication && !/\/(analysis|ai|assistant)$/.test(pathname))) return
  const now = Date.now(), key = `${request.socket.remoteAddress}:${authentication ? 'auth' : 'analysis'}`
  for (const [id, value] of attempts) if (now - value.time > 600000) attempts.delete(id)
  const entry = attempts.get(key) ?? { time: now, count: 0 }
  if (++entry.count > (authentication ? 20 : 10)) throw new HttpError(429, 'Слишком много попыток. Повторите через несколько минут.')
  attempts.set(key, entry)
}

async function handleRequest(request, response) {
  const { pathname } = new URL(request.url, 'http://localhost')
  if (!pathname.startsWith('/api/') && pathname !== '/api' && await serveStatic(request, response, pathname)) return
  limitRequest(request, pathname)
  if (request.method === 'POST') requireJson(request)

  const route = matchRoute(request.method, pathname)
  if (!route) throw new HttpError(404, 'Страница не найдена.')
  const user = route.public ? null : requireUser(request)

  const body = route.parseBody ? await readJson(request) : null
  const result = await route.handler({ request, user, body, params: route.params })
  sendJson(response, result)
}

export function createApp() {
  return createServer((request, response) => {
    handleRequest(request, response).catch((error) => {
      const knownError = error instanceof HttpError
      if (!knownError) console.error(error)
      if (!response.destroyed) {
        sendJson(response, {
          status: knownError ? error.status : 500,
          body: { error: knownError ? error.message : 'Ошибка сервера.' },
        })
      }
    })
  })
}
