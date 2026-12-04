import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRepositoryUrl } from '../src/integrations/github.client.js'
import { remotes } from '../src/integrations/git.client.js'
import { gitFixture } from './git-fixture.js'
import { connectRepository } from '../src/services/project.service.js'
import { projectRepository } from '../src/repositories/project.repository.js'

test('GitHub URLs accept repository roots and reject other hosts or subpages', () => {
  assert.deepEqual(parseRepositoryUrl(' https://github.com/octocat/Hello-World.git/ '), { owner: 'octocat', repo: 'Hello-World' })
  for (const url of ['http://github.com/a/b', 'https://github.com.evil.test/a/b', 'https://github.com@evil.test/a/b', 'https://github.com/a/b/tree/main', 'https://github.com/a/b?token=secret', 'https://github.com:444/a/b', 'file:///a/b', null]) {
    assert.throws(() => parseRepositoryUrl(url), { status: 400 })
  }
})

test('ownership, duplicate and concurrent connections use git without API keys', async (t) => {
  const originalRemote = remotes.github
  const originalFind = projectRepository.findByOwnerAndId
  const originalSave = projectRepository.save
  t.after(() => {
    remotes.github = originalRemote
    projectRepository.findByOwnerAndId = originalFind
    projectRepository.save = originalSave
  })
  const fixtures = { one: gitFixture({ 'a.js': 'const a = 1;' }), two: gitFixture({ 'b.js': 'const b = 1;' }) }
  let lookups = 0
  remotes.github = (owner, repo) => { lookups++; return fixtures[repo] }
  let record = { id: 'test', ownerId: 'owner', repositories: [] }
  projectRepository.findByOwnerAndId = (owner) => owner === 'owner' ? structuredClone(record) : undefined
  projectRepository.save = (project) => { record = structuredClone(project) }
  await assert.rejects(connectRepository({ id: 'other' }, 'test', 'https://github.com/owner/one'), { status: 404 })
  assert.equal(lookups, 0)
  await Promise.all(['one', 'two'].map((name) => connectRepository({ id: 'owner' }, 'test', `https://github.com/owner/${name}`)))
  assert.equal(record.repositories.length, 2)
  assert.equal((await connectRepository({ id: 'owner' }, 'test', 'https://github.com/OWNER/one')).project.repositories.length, 2)
})
