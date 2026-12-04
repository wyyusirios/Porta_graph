import test from 'node:test'
import assert from 'node:assert/strict'
import { loadRepository } from '../src/integrations/github-source.client.js'
import { metadata, parseRepositoryUrl } from '../src/integrations/github.client.js'
import { gitFixture, head } from './git-fixture.js'

const saved = { url: 'https://github.com/owner/test' }
const via = dir => ({ remote: () => dir })

test('clone pins the commit, reads sources from git objects and excludes links', async () => {
  const dir = gitFixture({ 'src/main.js': 'export const x = 1;', 'README.md': '# Test', 'logo.png': Buffer.from([0, 1, 2]) }, { branch: 'trunk' })
  const result = await loadRepository(saved, via(dir))
  assert.equal(result.commit, head(dir))
  assert.equal(result.repository.defaultBranch, 'trunk')
  assert.deepEqual(result.files.map(f => f.path), ['README.md', 'src/main.js'])
  assert.equal(result.files.find(f => f.path === 'src/main.js').text, 'export const x = 1;')
  assert.equal(result.inventory.find(f => f.path === 'logo.png').status, 'excluded')
  assert.match(result.repository.id, /^gh-[a-f0-9]{16}$/)
})

test('existing repository identifiers are kept for previously connected repositories', async () => {
  const dir = gitFixture({ 'a.js': 'const a = 1;' })
  const result = await loadRepository({ id: 42, fullName: 'owner/test', url: saved.url }, via(dir))
  assert.equal(result.repository.id, 42)
})

test('empty, binary-only and missing repositories do not create empty successful snapshots', async () => {
  await assert.rejects(loadRepository(saved, via(gitFixture({}, { empty: true }))), { status: 409 })
  await assert.rejects(loadRepository(saved, via(gitFixture({ 'a.js': Buffer.from([0, 0, 0]) }))), { status: 409 })
  await assert.rejects(loadRepository(saved, via(gitFixture({}, { empty: true }) + '-missing')), { status: 400 })
})

test('secrets in sources are redacted before analysis', async () => {
  const dir = gitFixture({ 'config.js': "const password = 'hunter2-secret'" })
  const result = await loadRepository(saved, via(dir))
  assert.ok(!result.files[0].text.includes('hunter2'))
})

test('metadata checks the repository with git and needs no API key', async () => {
  const dir = gitFixture({ 'a.js': 'const a = 1;' })
  const repository = await metadata('https://github.com/Owner/Test', via(dir))
  assert.equal(repository.fullName, 'Owner/Test')
  assert.equal(repository.defaultBranch, 'main')
  assert.equal(repository.id, (await metadata('https://github.com/owner/test', via(dir))).id)
  await assert.rejects(metadata('https://github.com/owner/test', via(dir + '-missing')), { status: 400 })
  await assert.rejects(metadata('https://github.com/owner/test', via(gitFixture({}, { empty: true }))), { status: 409 })
})

test('hostile URLs are refused before git runs', () => {
  for (const value of ['https://github.com/owner/../other/repo', 'https://github.com/owner/repo%2Ftree', 'https://github.com/a/b#key', 'https://127.0.0.1/a/b', 'https://github.com/a/b\n', 'https://github.com/-u/b', 'ext::sh -c x']) assert.throws(() => parseRepositoryUrl(value), { status: 400 })
})
