import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeSources } from '../src/services/source-analysis.js'
import { normalizeReports } from '../src/analysis/report-model.js'
import { securityCoverage } from '../src/analysis/security-coverage.js'
import { validateSnapshot } from '../src/analysis/snapshot-validation.js'
const repo = {id:701,fullName:'owner/context',url:'https://github.com/owner/context',defaultBranch:'main'}
const analyze = (text='const x = 1;', paths=['src/a.js']) => analyzeSources('context',[{repository:repo,commit:'a'.repeat(40),paths,files:[{path:'src/a.js',text}]}])
test('absence of tests is repository-tree evidence, not an arbitrary source line', () => {
  const s = analyze()
  const r = s.reports.find(r => r.ruleId === 'repository.tests')
  assert.equal(r.scope,'repository'); assert.equal(r.evidence[0].file,null); assert.equal(r.evidence[0].line,null)
  assert.deepEqual(r.evidence[0].patterns,['**/test/**','**/tests/**','**/__tests__/**','**/*.test.*','**/*.spec.*'])
  assert.equal(r.severity,'advice'); assert.match(r.recommendation,/README/); validateSnapshot(s)
  const before = JSON.stringify(s.reports); normalizeReports(s); assert.equal(JSON.stringify(s.reports),before)
})
test('different reports on one line remain distinct; exact semantic rule and location merge sources', () => {
  const s = analyze('element.innerHTML = value;')
  const original = s.reports.find(r => r.title === 'Запись HTML напрямую')
  s.reports.push({...structuredClone(original),id:'scan-1',origin:'semgrep',sources:['semgrep'],evidence:original.evidence.map(e=>({...e,id:e.id+'-scan'}))})
  s.reports.push({...structuredClone(original),id:'different',ruleId:'other-rule',title:'Другая проблема'})
  normalizeReports(s)
  assert.equal(s.reports.filter(r=>r.ruleId==='js-html-injection').length,1)
  assert.deepEqual(s.reports.find(r=>r.ruleId==='js-html-injection').sources,['static','semgrep'])
  assert.ok(s.reports.some(r=>r.ruleId==='other-rule'))
})
test('test discovery includes spec files and never claims complete absence from truncated trees', () => {
  assert.equal(analyze('const x=1;',['src/a.js','src/a.spec.js']).reports.some(r=>r.ruleId==='repository.tests'),false)
  const s=analyzeSources('partial',[{repository:repo,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'const x=1;'}],coverage:{treeTruncated:true}}])
  assert.equal(s.reports.some(r=>r.ruleId==='repository.tests'),false)
})
test('TLS AST check distinguishes literal false, safe true and string/comment mentions', () => {
  const bad=analyze('const config={rejectUnauthorized:false};')
  const r=bad.reports.find(r=>r.ruleId==='tls.reject-unauthorized')
  assert.equal(r.cwe,'CWE-295'); assert.equal(r.status,'POTENTIAL'); assert.equal(r.evidence[0].line,1)
  for(const text of ['const config={rejectUnauthorized:true};','// rejectUnauthorized: false','const text="rejectUnauthorized: false";']) assert.equal(analyze(text).reports.some(r=>r.ruleId==='tls.reject-unauthorized'),false)
  const coverage=securityCoverage(bad)[0].checks
  assert.equal(coverage.find(c=>c.tool==='own-tls').status,'CHECKED')
  assert.equal(coverage.find(c=>c.category==='Контроль доступа и JWT').status,'NOT_STARTED')
  delete bad.meta.securityRulesVersion
  assert.equal(securityCoverage(bad)[0].checks.find(c=>c.tool==='own-tls').status,'NOT_STARTED')
})
test('cross-repository package-name match is explicit and uncertain; duplicate package names are not linked',()=>{
  const first={...repo,id:801},second={...repo,id:802,fullName:'owner/shared'},third={...repo,id:803,fullName:'owner/duplicate'}
  const input=(repository,json)=>({repository,commit:'a'.repeat(40),paths:['package.json'],files:[{path:'package.json',text:JSON.stringify(json)}]})
  const a=input(first,{name:'consumer',dependencies:{shared:'1.0.0'}}),b=input(second,{name:'shared'})
  const s=analyzeSources('multi',[a,b]),edge=s.edges.find(e=>e.relationKind==='declared_project_dependency')
  assert.equal(edge.from,'repo-801');assert.equal(edge.to,'repo-802');assert.equal(edge.confidence,0.6);assert.ok(edge.evidence.basis);validateSnapshot(s)
  assert.equal(analyzeSources('ambiguous',[a,b,input(third,{name:'shared'})]).edges.some(e=>e.relationKind==='declared_project_dependency'),false)
})
