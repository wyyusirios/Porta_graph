import test from 'node:test'
import assert from 'node:assert/strict'
import { projectRepository } from '../src/repositories/project.repository.js'
import { projectController } from '../src/controllers/project.controller.js'
import { enqueueAnalysis } from '../src/services/analysis-jobs.service.js'
import { remotes } from '../src/integrations/git.client.js'
import { gitFixture } from './git-fixture.js'

test('adding a repository queues analysis automatically, deduplicates jobs, preserves history and enforces owner', async t => {
  const old = { find: projectRepository.findByOwnerAndId, save: projectRepository.save, remote: remotes.github, auto: process.env.ANALYSIS_AUTOSTART }
  const records = new Map(), user = { id: 'owner' }, id = 'a'.repeat(8)
  records.set(id, { id, ownerId: user.id, kind: 'real', name: 'test', repositories: [], runs: [], confirmed: [] })
  projectRepository.findByOwnerAndId = (owner, key) => records.get(key)?.ownerId === owner ? structuredClone(records.get(key)) : null
  projectRepository.save = project => records.set(project.id, structuredClone(project))
  process.env.ANALYSIS_AUTOSTART = 'true'
  const fixture = gitFixture({ 'index.js': 'const invalid = ;' })
  remotes.github = () => fixture
  t.after(() => { projectRepository.findByOwnerAndId = old.find; projectRepository.save = old.save; remotes.github = old.remote; process.env.ANALYSIS_AUTOSTART = old.auto })
  const response = await projectController.connect({ user, params: { projectId: id, action: 'repositories' }, body: { url: 'https://github.com/owner/source' } })
  assert.equal(response.body.project.analysisJob.status, 'queued')
  const jobId = response.body.project.analysisJob.id
  assert.equal(enqueueAnalysis(user, id).project.analysisJob.id, jobId)
  assert.throws(() => enqueueAnalysis({ id: 'other' }, id), { status: 404 })
  for (let i = 0; i < 1000 && records.get(id).analysisJob.status !== 'completed'; i++) await new Promise(resolve => setTimeout(resolve, 10))
  const done = records.get(id)
  assert.equal(done.analysisJob.status, 'completed')
  assert.ok(done.snapshot.nodes.length)
  assert.ok(done.runs[0].reports.some(r => r.title === 'Ошибка синтаксиса'))
  assert.equal(done.runs[0].verification.repositories[0].steps[0].status, 'unavailable')
  assert.equal(done.runs.length, 1)
})
