import test from 'node:test'
import assert from 'node:assert/strict'
import { runAnalysis, confirmNode } from '../src/services/analysis.service.js'
import { projectRepository } from '../src/repositories/project.repository.js'
import { createServer } from 'node:http'
import { remotes } from '../src/integrations/git.client.js'

test('per-project/global locks, confirmation conflict, failure preservation and retry', async (t) => {
  const originalRemote = remotes.github, originalFind = projectRepository.findByOwnerAndId, originalSave = projectRepository.save
  t.after(() => { remotes.github = originalRemote; server.close(); projectRepository.findByOwnerAndId = originalFind; projectRepository.save = originalSave })
  const records = new Map(['a', 'b', 'c'].map((id) => [id, { id, kind: 'real', ownerId: 'owner', name: id, repositories: [{ url: 'https://github.com/owner/test' }], snapshot: { nodes: [{ id: 'existing' }] }, confirmed: [], runs: [{ id: 1 }] }]))
  projectRepository.findByOwnerAndId = (owner, id) => owner === 'owner' ? structuredClone(records.get(id)) : undefined
  projectRepository.save = (project) => records.set(project.id, structuredClone(project))
  const pending = []
  // A local git server that answers only when the test releases it.
  const server = createServer((request, response) => pending.push(() => { response.statusCode = 500; response.end() }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  remotes.github = () => `http://127.0.0.1:${server.address().port}/repo.git`
  const first = runAnalysis({ id: 'owner' }, 'a').catch((error) => error)
  const second = runAnalysis({ id: 'owner' }, 'b').catch((error) => error)
  await assert.rejects(runAnalysis({ id: 'owner' }, 'a'), { status: 409 })
  await assert.rejects(runAnalysis({ id: 'owner' }, 'c'), { status: 429 })
  assert.throws(() => confirmNode({ id: 'owner' }, 'a', 'existing'), { status: 409 })
  while (pending.length < 2) await new Promise((resolve) => setTimeout(resolve, 20))
  for (const release of pending) release()
  assert.equal((await first).status, 502); assert.equal((await second).status, 502)
  assert.equal(records.get('a').runs.length, 1)
  assert.equal(records.get('a').snapshot.nodes[0].id, 'existing')
  assert.equal(records.get('b').lastAttempt.status, 'failed')
  remotes.github = () => 'http://127.0.0.1:9/offline.git'
  await assert.rejects(runAnalysis({ id: 'owner' }, 'a'), { status: 502 })
  assert.equal(records.get('c').lastAttempt, undefined)
})
