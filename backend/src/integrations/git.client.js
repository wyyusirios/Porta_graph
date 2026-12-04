// Public GitHub repositories are read with the git program over anonymous HTTPS:
// no API keys, no sign-in, and no GitHub REST API quota.
import { spawn } from 'node:child_process'
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HttpError } from '../http/http-error.js'
import { limits } from '../config/analysis.config.js'

let emptyConfig
async function isolatedConfig() {
  // An empty global config keeps the user's credential helpers, URL rewrites and
  // hooks away from git, so only anonymous access to public repositories works.
  emptyConfig ??= (async () => { const file = join(await mkdtemp(join(tmpdir(), 'portagraph-gitconfig-')), 'config'); await writeFile(file, ''); return file })()
  return emptyConfig
}

function failure(stderr, code) {
  const text = String(stderr)
  if (code === 'ENOENT') return new HttpError(503, 'На сервере не установлен git. Установите git и перезапустите сервер.')
  if (/could not read Username|Authentication failed|terminal prompts disabled|Repository not found|not found|does not appear to be a git repository|returned error: 40[134]/i.test(text)) return new HttpError(400, 'Публичный репозиторий не найден. Проверьте ссылку: приватные репозитории не поддерживаются.')
  if (/Could not resolve host|Failed to connect|Connection (?:timed out|refused|reset)|unable to access|SSL|TLS|Operation timed out|early EOF|RPC failed/i.test(text)) return new HttpError(502, 'Не удалось подключиться к GitHub. Проверьте подключение к интернету и повторите анализ.')
  return new HttpError(502, 'git не смог загрузить репозиторий. Повторите анализ позже.')
}

export async function runGit(args, { cwd, signal, input, timeout = limits.gitTimeout, maxOutput = 8 * 1048576 } = {}) {
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '',
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: await isolatedConfig(),
    GIT_NO_LAZY_FETCH: '1', GIT_LFS_SKIP_SMUDGE: '1', LC_ALL: 'C',
  }
  const stop = AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(timeout)])
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['-c', 'credential.helper=', '-c', 'protocol.ext.allow=never', ...args], { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    const out = []; let size = 0, stderr = '', settled = false
    const done = (error, value) => { if (settled) return; settled = true; stop.removeEventListener('abort', onAbort); error ? reject(error) : resolve(value) }
    const onAbort = () => { child.kill(); done(signal?.aborted ? signal.reason : new HttpError(504, 'GitHub не ответил вовремя. Повторите анализ позже.')) }
    if (stop.aborted) return onAbort()
    stop.addEventListener('abort', onAbort, { once: true })
    child.stdout.on('data', chunk => { size += chunk.length; if (size > maxOutput) { child.kill(); done(new HttpError(413, 'Ответ git превышает лимит.')) } else out.push(chunk) })
    child.stderr.on('data', chunk => { if (stderr.length < 8192) stderr += chunk })
    child.on('error', error => done(failure(stderr, error.code)))
    child.on('close', code => code === 0 ? done(null, Buffer.concat(out)) : done(failure(stderr)))
    child.stdin.on('error', () => {})
    child.stdin.end(input ?? '')
  })
}

// Tests replace remotes.github with a local repository path.
export const remotes = { github: (owner, repo) => `https://github.com/${owner}/${repo}.git` }
export const githubRemote = (owner, repo) => remotes.github(owner, repo)

// Default branch and its newest commit, without downloading files.
export async function remoteHead(remote, { signal } = {}) {
  const text = (await runGit(['ls-remote', '--symref', '--', remote, 'HEAD'], { signal, timeout: 30000 })).toString('utf8')
  const branch = text.match(/^ref: refs\/heads\/(\S+)\tHEAD$/m)?.[1]
  const commit = text.match(/^([a-f0-9]{40})\tHEAD$/m)?.[1]
  if (!commit) throw new HttpError(409, 'Репозиторий пуст или не содержит коммитов.')
  return { branch: branch ?? null, commit }
}

async function directoryBytes(dir) {
  let total = 0
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true }).catch(() => [])) {
    if (entry.isFile()) total += (await stat(join(entry.parentPath ?? entry.path, entry.name)).catch(() => ({ size: 0 }))).size
  }
  return total
}

// Shallow clone of the newest commit. Files are not checked out: blobs are read
// straight from the object store, and blobs larger than the per-file limit are
// never downloaded.
export async function withClone(remote, work, { signal } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'portagraph-repo-'))
  try {
    const guard = new AbortController()
    const watch = setInterval(async () => { if (await directoryBytes(dir) > limits.cloneBytes) guard.abort(new HttpError(413, `Репозиторий больше ${Math.round(limits.cloneBytes / 1048576)} МБ и не может быть загружен.`)) }, 2000)
    try {
      await runGit(['clone', '--quiet', '--depth', '1', '--single-branch', '--no-tags', '--no-checkout', `--filter=blob:limit=${limits.fileBytes}`, '--', remote, join(dir, 'repo')], { signal: signal ? AbortSignal.any([signal, guard.signal]) : guard.signal })
    } catch (error) { throw guard.signal.aborted ? guard.signal.reason : error } finally { clearInterval(watch) }
    const cwd = join(dir, 'repo')
    const commit = (await runGit(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { cwd, signal }).catch(() => Buffer.from(''))).toString().trim()
    if (!/^[a-f0-9]{40}$/.test(commit)) throw new HttpError(409, 'Репозиторий пуст или не содержит коммитов.')
    const branch = (await runGit(['symbolic-ref', '--quiet', '--short', 'HEAD'], { cwd, signal }).catch(() => Buffer.from(''))).toString().trim() || null
    return await work({ cwd, commit, branch })
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
  }
}

// Same shape as a GitHub tree entry: { path, mode, type, sha, size }.
export async function listTree(cwd, { signal } = {}) {
  const raw = await runGit(['ls-tree', '-r', '-l', '-z', '--full-tree', 'HEAD'], { cwd, signal, maxOutput: 64 * 1048576 })
  const entries = raw.toString('utf8').split('\0').filter(Boolean).map(line => {
    const tab = line.indexOf('\t'), [mode, type, sha, size] = line.slice(0, tab).split(/\s+/)
    return { path: line.slice(tab + 1), mode, type, sha, size: size === '-' ? undefined : Number(size) }
  })
  return { tree: entries.slice(0, limits.tree), truncated: entries.length > limits.tree }
}

// Reads many blobs in one `git cat-file --batch` call. Missing blobs map to null.
export async function readBlobs(cwd, shas, { signal } = {}) {
  const result = new Map()
  if (!shas.length) return result
  const expected = shas.length * 64 + limits.totalBytes + shas.length * 2
  const raw = await runGit(['cat-file', '--batch'], { cwd, signal, input: shas.join('\n') + '\n', maxOutput: expected })
  let at = 0
  while (at < raw.length) {
    const end = raw.indexOf(10, at)
    if (end < 0) break
    const [sha, type, size] = raw.subarray(at, end).toString('utf8').split(' ')
    at = end + 1
    if (type === 'missing' || size === undefined) { result.set(sha, null); continue }
    const length = Number(size)
    result.set(sha, type === 'blob' ? raw.subarray(at, at + length) : null)
    at += length + 1
  }
  return result
}
