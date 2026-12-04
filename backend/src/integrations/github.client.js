import { HttpError } from '../http/http-error.js'
import { createHash } from 'node:crypto'
import { githubRemote, remoteHead } from './git.client.js'

export function parseRepositoryUrl(value) {
  if (typeof value !== 'string' || /[\x00-\x1f\x7f]|%|\\|(?:^|\/)\.\.(?:\/|$)/.test(value)) throw new HttpError(400, 'Некорректная ссылка GitHub.')
  let url
  try { url = new URL(typeof value === 'string' ? value.trim() : '') } catch {
    throw new HttpError(400, 'Введите ссылку https://github.com/owner/repo.')
  }
  const match = url.pathname.match(/^\/([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9_.-]+)\/?$/)
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port || url.username || url.password || url.search || url.hash || !match) {
    throw new HttpError(400, 'Нужна ссылка на корень репозитория: https://github.com/owner/repo.')
  }
  const owner = match[1]
  const repo = match[2].replace(/\.git$/i, '')
  if (!repo || repo === '.' || repo === '..') throw new HttpError(400, 'Некорректное имя репозитория.')
  return { owner, repo }
}

// Stable identifier without the GitHub API: derived from the repository name.
export function repositoryId(fullName) {
  return 'gh-' + createHash('sha256').update(fullName.toLowerCase()).digest('hex').slice(0, 16)
}

export function describeRepository({ owner, repo }, branch = null) {
  const fullName = `${owner}/${repo}`
  return { id: repositoryId(fullName), fullName, url: `https://github.com/${fullName}`, defaultBranch: branch ?? '', description: '', language: null, connectedAt: Date.now() }
}

// Checks that the repository exists and is public with one anonymous git request.
export async function metadata(value, { signal, remote = githubRemote } = {}) {
  const parsed = parseRepositoryUrl(value)
  const { branch } = await remoteHead(remote(parsed.owner, parsed.repo), { signal })
  return describeRepository(parsed, branch)
}
