import test from 'node:test'
import assert from 'node:assert/strict'
import {analysisAILabel} from '../src/reporting.js'
test('AI history distinguishes disabled and unknown legacy runs from failed requests',()=>{
 assert.equal(analysisAILabel({mode:'static'},{status:'disabled'}),'Не запускался')
 assert.equal(analysisAILabel({mode:'static',ai:{status:'unavailable'}}),'Не получен')
 assert.equal(analysisAILabel({mode:'static'}),'Нет данных')
 assert.equal(analysisAILabel({mode:'static+ai'}),'Получен')
 assert.equal(analysisAILabel({ai:{status:'completed'}},{status:'disabled'}),'Получен')
})
