import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeSources } from '../src/services/source-analysis.js'
import { runAnalysis } from '../src/services/analysis.service.js'
import { projectRepository } from '../src/repositories/project.repository.js'
import { remotes } from '../src/integrations/git.client.js'
import { gitFixture, head } from './git-fixture.js'

const repository = { id: 7, fullName: 'owner/test', url: 'https://github.com/owner/test', defaultBranch: 'main', language: 'TypeScript' }
const commit = 'a'.repeat(40)
const files = [
  { path: 'src/main.ts', text: "import {x} from '../lib/x.js'; import './missing.js'; eval(userInput);" },
  { path: 'lib/x.ts', text: 'export const x = 1;' },
  { path: 'src/broken.ts', text: 'const x = ;' },
  { path: 'package.json', text: '{ invalid json' },
  { path: 'tsconfig.json', text: '{ // allowed comment\n "compilerOptions": { "strict": true, }, }' },
]

test('real syntax errors, missing imports and risky calls create reports with source locations', () => {
  const result = analyzeSources('test', [{ repository, files, paths: files.map((f) => f.path), commit }])
  assert.equal(result.kind, 'source')
  assert.equal(result.checkedFiles, 5)
  assert.equal(result.reports.filter((r) => r.severity !== 'advice').length, 4)
  assert.ok(result.reports.some((r) => r.title === 'Ошибка синтаксиса' && r.location.includes('broken.ts:1')))
  assert.ok(result.reports.some((r) => r.description.includes('./missing.js')))
  assert.ok(!result.reports.some((r) => r.location.includes('tsconfig.json')))
  assert.ok(!result.reports.some((r) => r.description.includes('../lib/x.js')))
  assert.ok(result.edges.some((e) => e.evidence.code.includes("'../lib/x.js'")))
  assert.ok(result.edges.every((edge) => result.nodes.some((n) => n.id === edge.from) && result.nodes.some((n) => n.id === edge.to)))
  assert.equal(result.documents.length, 3)
  const main = result.sourceFiles.find((file) => file.name === 'src/main.ts')
  const dependency = result.sourceFiles.find((file) => file.name === 'lib/x.ts')
  assert.deepEqual(main.dependencies, [dependency.id])
})

test('analysis loads immutable commit from GitHub, persists snapshot, and keeps previous result on failure', async (t) => {
  const originalRemote = remotes.github
  const originalFind = projectRepository.findByOwnerAndId
  const originalSave = projectRepository.save
  t.after(() => { remotes.github = originalRemote; projectRepository.findByOwnerAndId = originalFind; projectRepository.save = originalSave })
  let project = { id: 'test', ownerId: 'owner', name: 'test', repositories: [repository], runs: [], confirmed: [] }
  projectRepository.findByOwnerAndId = (owner) => owner === 'owner' ? structuredClone(project) : undefined
  projectRepository.save = (value) => { project = structuredClone(value) }
  const fixture = gitFixture(Object.fromEntries(files.map((f) => [f.path, f.text])))
  remotes.github = () => fixture
  const first = await runAnalysis({ id: 'owner' }, 'test')
  assert.ok(first.snapshot.nodes.length > 0)
  assert.equal(project.runs.length, 1)
  assert.deepEqual(project.runs[0].ai, project.snapshot.meta.ai)
  assert.equal(project.runs[0].aiSummary, project.snapshot.aiSummary ?? null)
  assert.equal(project.snapshot.commits[0].commit, head(fixture))
  const previous = project.snapshot.reports.length
  remotes.github = () => 'http://127.0.0.1:9/offline.git'
  await assert.rejects(runAnalysis({ id: 'owner' }, 'test'), { status: 502 })
  assert.equal(project.runs.length, 1)
  assert.equal(project.snapshot.reports.length, previous)
})
