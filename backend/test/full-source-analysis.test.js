import test from 'node:test'
import assert from 'node:assert/strict'
import { selectFiles } from '../src/analysis/file-selection.js'
import { analyzeSources, analyzeSourcesAsync } from '../src/services/source-analysis.js'
import { loadRepository } from '../src/integrations/github-source.client.js'
import { validateSnapshot } from '../src/analysis/snapshot-validation.js'
import { attachVerification } from '../src/verification/report-adapters.js'
import { gitFixture } from './git-fixture.js'
const repository = { id: 7, fullName: 'owner/large', url: 'https://github.com/owner/large', defaultBranch: 'main' }

test('checks files beyond the old 18-file cutoff and records read-only/excluded states honestly', async () => {
  const files = Array.from({length: 80}, (_,i) => ({ path: `src/file${String(i).padStart(3,'0')}.js`, text: i === 79 ? "import './missing.js'; const broken = ;" : 'export const value = 1;' }))
  files.push({ path: 'worker.py', text: 'print("hello")' })
  const tree = [...files.map(f => ({ path:f.path, size:100, type:'blob', mode:'100644' })), { path:'.env', size:10, type:'blob' }, {path:'app.exe', size:999, type:'blob'}]
  const { inventory, selected } = selectFiles(tree)
  assert.equal(selected.length, 81)
  const input = { repository, commit:'a'.repeat(40), paths:tree.map(f=>f.path), files, inventory:inventory.map(f => f.status === 'pending' ? {...f,status:'read'} : f) }
  const events = []
  const snapshot = validateSnapshot(await analyzeSourcesAsync('large',[input], { onProgress: e=>events.push(e) }))
  assert.ok(events.length >= 5)
  assert.equal(snapshot.meta.coverage.syntaxCheckedFiles, 80)
  assert.equal(snapshot.meta.coverage.readOnlyFiles, 1)
  assert.equal(snapshot.meta.coverage.excludedFiles, 2)
  assert.ok(snapshot.reports.some(r=>r.title==='Ошибка синтаксиса' && r.location.includes('file079.js')))
  assert.equal(snapshot.fileInventory.find(f=>f.path==='worker.py').status,'read_only')
})
test('more than twelve real groups and their imports remain represented', () => {
  const files = Array.from({length: 30},(_,i)=>({path:`module${i}/index.js`,text:i<29?`import '../module${i+1}/index.js';`:'export const value = 1;'}))
  const snapshot = validateSnapshot(analyzeSources('groups',[{repository,commit:'a'.repeat(40),files,paths:files.map(f=>f.path)}]))
  assert.equal(snapshot.nodes.length,31)
  assert.equal(snapshot.edges.length,29)
  assert.equal(snapshot.fileLinks.length,29)
  assert.equal(snapshot.meta.graphCoverage.omittedGroups,0)
})
test('selection budgets produce per-file reasons rather than silently losing sources', () => {
  const result=selectFiles([{path:'a.js',type:'blob',size:20},{path:'b.js',type:'blob',size:20},{path:'c.py',type:'blob',size:2000000}],{byteBudget:20})
  assert.equal(result.selected.length,1)
  assert.equal(result.inventory.find(f=>f.path==='b.js').reason,'total_size')
  assert.equal(result.inventory.find(f=>f.path==='c.py').reason,'file_size')
})
test('nested folders of a cloned repository are read completely', async () => {
  const result=await loadRepository(repository,{remote:()=>gitFixture({'src/a.js':'const x=1;','src/deep/b.js':'const y=2;'})})
  assert.equal(result.coverage.treeTruncated,false)
  assert.deepEqual(result.files.map(f=>f.path),['src/a.js','src/deep/b.js'])
})

test('Python AST facts update coverage and add only imports resolving to actual project files', () => {
  const files = [{path:'app/main.py',text:'from service.util import value'}, {path:'service/util.py',text:'value = 1'}]
  const snapshot = analyzeSources('python',[{repository,commit:'a'.repeat(40),files,paths:files.map(f=>f.path)}])
  attachVerification(snapshot,{id:'python-check',repositories:[{repositoryId:7,repository:repository.fullName,commit:'a'.repeat(40),steps:[],pythonAnalysis:{files:files.map(f=>f.path),python:'3.11',partial:false,imports:[{file:'app/main.py',line:1,module:'service.util',level:0},{file:'app/main.py',line:2,module:'external_dependency',level:0}]}}]})
  validateSnapshot(snapshot)
  assert.equal(snapshot.meta.coverage.pythonCheckedFiles,2)
  assert.equal(snapshot.meta.coverage.syntaxCheckedFiles,2)
  assert.equal(snapshot.meta.coverage.readOnlyFiles,0)
  assert.equal(snapshot.edges.length,1)
  assert.equal(snapshot.fileLinks[0].to,'service/util.py')
})

test('one unreadable file does not discard successfully loaded files', async () => {
  const result=await loadRepository(repository,{remote:()=>gitFixture({'bad.js':Buffer.from([0xff,0xfe,0x41]),'good.js':'const x=1;'})})
  assert.equal(result.coverage.filesRead,1)
  assert.equal(result.inventory.find(f=>f.path==='bad.js').status,'unsupported')
  assert.equal(result.inventory.find(f=>f.path==='good.js').status,'read')
})
