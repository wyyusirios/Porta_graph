import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const directory = await mkdtemp(join(tmpdir(),'portagraph-ai-'))
process.env.PORTAGRAPH_DATA_DIR = directory
const { projectAI } = await import('../src/services/project-ai.service.js')
const { aiAction } = await import('../src/services/ai-actions.service.js')
const { projectRepository } = await import('../src/repositories/project.repository.js')
const { analyzeSources } = await import('../src/services/source-analysis.js')
const repository={id:901,fullName:'owner/ai',url:'https://github.com/owner/ai'}
const fixture=()=>analyzeSources('ai',[{repository,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'export const x=1;'}]}])
const completion=()=>Response.json({model:'model',usage:{prompt_tokens:100,completion_tokens:50,total_tokens:150},choices:[{finish_reason:'stop',message:{content:JSON.stringify({summary:'Проверены доступные исходники. Уточните документированную команду тестов.',components:[],recommendations:[],limitations:[],riskAssessments:[]})}}]})
test.after(()=>rm(directory,{recursive:true,force:true}))
test('AI cache separates owners, projects, models and questions and reuses identical facts',async()=>{
  let calls=0
  const aiOptions={model:'test/model',key:'test-cache-key',fetchImpl:async()=>{calls++;return completion()}}
  const options={userId:'one',projectId:'one',aiOptions}
  const first=await projectAI(fixture(),options)
  assert.equal(first.meta.ai.usage.total_tokens,150)
  const second=await projectAI(fixture(),options)
  assert.equal(calls,1);assert.equal(second.meta.ai.cacheHit,true);assert.equal(second.meta.ai.requestUsage.total_tokens,0)
  await projectAI(fixture(),{...options,userId:'two'})
  await projectAI(fixture(),{...options,projectId:'two'})
  await projectAI(fixture(),{...options,question:'Назначение компонента?'})
  await projectAI(fixture(),{...options,aiOptions:{...aiOptions,model:'other/model'}})
  assert.equal(calls,5)
})
test('AI-only refresh uses saved code, preserves checks and owner authorization; failed response retains existing reports',async t=>{
  process.env.NVIDIA_API_KEY='test-refresh-key';process.env.NVIDIA_MODEL='test/model'
  const project={id:'refresh',ownerId:'owner',kind:'real',name:'test',repositories:[repository],snapshot:fixture(),runs:[{id:1,verification:{repositories:[]}}]}
  projectRepository.save(project)
  let calls=0
  t.mock.method(globalThis,'fetch',async url=>{assert.equal(url,'https://integrate.api.nvidia.com/v1/chat/completions');calls++;return completion()})
  await assert.rejects(aiAction({id:'stranger'},project.id),{status:404})
  const details=await aiAction({id:'owner'},project.id)
  assert.equal(details.project.runs.length,1);assert.equal(details.project.runs[0].id,1);assert.equal(details.snapshot.meta.ai.status,'completed')
  assert.equal(calls,1); assert.ok(details.snapshot.aiSummary)
  await aiAction({id:'owner'},project.id,'Что проверялось?')
  assert.equal(projectRepository.findByOwnerAndId('owner',project.id).conversations.length,1)
  process.env.NVIDIA_MODEL='other/model'
  t.mock.method(globalThis,'fetch',async()=>new Response('',{status:503}))
  const prior=projectRepository.findByOwnerAndId('owner',project.id).snapshot.reports
  const failed=await aiAction({id:'owner'},project.id)
  assert.deepEqual(failed.snapshot.reports,prior);assert.equal(failed.snapshot.meta.ai.status,'unavailable');assert.ok(failed.snapshot.previousAI.summary)
})

test('historical document retries its own saved context without changing latest snapshot',async t=>{
  const {saveReportDocument}=await import('../src/analysis/report-document.js')
  process.env.NVIDIA_API_KEY='test-history-key';process.env.NVIDIA_MODEL='test/model'
  const old=fixture(),latest=fixture();latest.summary='LATEST_UNCHANGED'
  const run={id:1,time:1,reports:old.reports,verification:{repositories:[]}}
  const p={id:'history',ownerId:'owner',kind:'real',name:'test',repositories:[repository],snapshot:latest,runs:[{id:2},run]}
  saveReportDocument(p,old,run);projectRepository.save(p)
  t.mock.method(globalThis,'fetch',async()=>completion())
  const result=await aiAction({id:'owner'},p.id,undefined,1)
  assert.equal(result.snapshot.summary,'LATEST_UNCHANGED')
  assert.equal(result.project.reportDocuments[0].ai.status,'completed')
  assert.equal(result.project.reportDocuments[0].revisions.length,1)
  assert.deepEqual(result.project.reportDocuments[0].verification,run.verification)
})


test('assistant persists running and completed requests and sends only the selected dialogue history',async t=>{
 process.env.NVIDIA_API_KEY='test-dialog-key';process.env.NVIDIA_MODEL='test/model'
 const p={id:'dialogue',ownerId:'owner',kind:'real',name:'test',repositories:[repository],snapshot:fixture(),runs:[{id:1}]};projectRepository.save(p)
 const contexts=[]
 t.mock.method(globalThis,'fetch',async(url,options)=>{
   assert.equal(projectRepository.findByOwnerAndId('owner',p.id).assistantJob.status,'running')
   contexts.push(JSON.parse(JSON.parse(options.body).messages[1].content));return completion()
 })
 await aiAction({id:'owner'},p.id,'Отвечай кратко',undefined,'dialog-a')
 assert.equal(projectRepository.findByOwnerAndId('owner',p.id).assistantJob.status,'completed')
 await aiAction({id:'owner'},p.id,'А как проверить?',undefined,'dialog-a')
 assert.equal(contexts[1].conversation[0].question,'Отвечай кратко')
 await aiAction({id:'owner'},p.id,'Другой вопрос',undefined,'dialog-b')
 assert.deepEqual(contexts[2].conversation,[])
 const saved=projectRepository.findByOwnerAndId('owner',p.id)
 assert.equal(saved.conversations.length,3);assert.equal(saved.conversations[0].dialogId,'dialog-a');assert.ok(saved.conversations[0].id)
 await assert.rejects(aiAction({id:'stranger'},p.id,'Вопрос',undefined,'dialog-a'),{status:404})
})
