// Serves the built frontend (frontend/dist) from the API server, so one process
// hosts both the site and /api on the same origin (needed for the session cookie).
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
}

export function staticRoot() {
  return process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : null
}

async function findFile(root, pathname) {
  let decoded
  try { decoded = decodeURIComponent(pathname) } catch { return null }
  if (decoded.includes('\0')) return null
  const target = resolve(root, '.' + (decoded.endsWith('/') ? decoded + 'index.html' : decoded))
  if (target !== root && !target.startsWith(root + sep)) return null
  try {
    const info = await stat(target)
    if (info.isFile()) return { file: target, size: info.size }
    if (info.isDirectory()) {
      const index = resolve(target, 'index.html'), indexInfo = await stat(index)
      if (indexInfo.isFile()) return { file: index, size: indexInfo.size }
    }
  } catch {}
  return null
}

// Returns true when the request was answered with a static file.
export async function serveStatic(request, response, pathname) {
  const root = staticRoot()
  if (!root || !['GET', 'HEAD'].includes(request.method)) return false
  const appRoute = /^\/(?:projects|overview|repositories|analysis|map|changes|findings|security|impact|assistant|docs|source|code)(?:\/[^\\\0]*)?$/.test(pathname)
  const found = await findFile(root, appRoute ? '/app.html' : pathname)
  if (!found) return false
  const extension = extname(found.file).toLowerCase()
  // Vite puts content-hashed bundles in /assets/: they never change for a given name.
  const immutable = pathname.startsWith('/assets/') && extension !== '.txt'
  response.writeHead(200, {
    'Content-Type': types[extension] ?? 'application/octet-stream',
    'Content-Length': found.size,
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : extension === '.html' ? 'no-cache' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  })
  if (request.method === 'HEAD') { response.end(); return true }
  await new Promise((done, fail) => {
    createReadStream(found.file).on('error', fail).pipe(response).on('finish', done).on('error', fail)
  })
  return true
}
