import { serverConfig } from '../config/server.config.js'
import { HttpError } from './http-error.js'

export function requireJson(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new HttpError(415, 'Ожидается application/json.')
  }
}

export async function readJson(request) {
  const chunks = []
  let size = 0

  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > serverConfig.requestBodyLimit) {
      request.resume()
      throw new HttpError(413, 'Слишком большой запрос.')
    }
    chunks.push(chunk)
  }

  let body
  try {
    body = JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new HttpError(400, 'Некорректный JSON.')
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Ожидается объект JSON.')
  }
  return body
}

export function sendJson(response, { status, body, headers }) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  })
  response.end(JSON.stringify(body))
}
