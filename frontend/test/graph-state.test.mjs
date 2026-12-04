import test from 'node:test'
import assert from 'node:assert/strict'
import {graphStateKey,readGraphState,saveGraphState,clearGraphState} from '../src/graph/graphState.js'
test('manual graph state is scoped to project, view and source revision and can be reset',()=>{
 const records=new Map(),storage={getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)}
 const key=graphStateKey('one','map','commit-a'),state={direction:'LR',positions:{a:{x:200,y:40}},viewport:{x:15,y:25,zoom:.8}}
 assert.equal(saveGraphState(key,state,storage),true);assert.deepEqual(readGraphState(key,storage),state)
 assert.equal(readGraphState(graphStateKey('two','map','commit-a'),storage),null)
 assert.equal(readGraphState(graphStateKey('one','changes','commit-a'),storage),null)
 assert.equal(readGraphState(graphStateKey('one','map','commit-b'),storage),null)
 clearGraphState(key,storage);assert.equal(readGraphState(key,storage),null)
})
test('invalid saved coordinates are excluded and unavailable storage retains navigation state in memory',()=>{
 const key='memory-test',state={direction:'TB',positions:{good:{x:0,y:8},bad:{x:null,y:Infinity}},viewport:{x:0,y:0,zoom:99}}
 const blocked={getItem(){return null},setItem(){throw Error('disabled')}}
 assert.equal(saveGraphState(key,state,blocked),false)
 const loaded=readGraphState(key,blocked);assert.deepEqual(loaded.positions,{good:{x:0,y:8}});assert.equal(loaded.viewport,undefined)
})
