import test from 'node:test'
import assert from 'node:assert/strict'
import { projectRepository } from '../src/repositories/project.repository.js'
import { enqueueAnalysis,cancelAnalysis,getAnalysisStatus } from '../src/services/analysis-jobs.service.js'
test('queued cancellation preserves snapshot and cannot be performed by another owner',t=>{
  let record={id:'cancel-test',ownerId:'owner',kind:'real',name:'cancel',repositories:[{id:1,fullName:'owner/source'}],runs:[],confirmed:[],snapshot:{sentinel:'previous'}}
  t.mock.method(projectRepository,'findByOwnerAndId',(owner,id)=>owner===record.ownerId&&id===record.id?structuredClone(record):null)
  t.mock.method(projectRepository,'save',p=>{record=structuredClone(p)})
  enqueueAnalysis({id:'owner'},record.id)
  assert.throws(()=>cancelAnalysis({id:'other'},record.id),{status:404})
  cancelAnalysis({id:'owner'},record.id)
  assert.equal(getAnalysisStatus({id:'owner'},record.id).analysisJob.status,'cancelled')
  assert.deepEqual(record.snapshot,{sentinel:'previous'});assert.equal(record.runs.length,0)
})
