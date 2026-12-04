import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutGraph,CARD_WIDTH,CARD_HEIGHT } from '../src/graph/graphLayout.js'
import { routeGraph,segmentClear } from '../src/graph/edgeRouting.js'
import { potentialImpact } from '../src/graph/impactGraph.js'
import { classifyGraphNodes,categoryOf } from '../src/graph/categories.js'
import { unifiedReports,isSecurityFinding } from '../src/reporting.js'

const node=(id,role='module')=>({id,name:id,role,type:'module'})

test('cyclic architecture is laid out compactly without deleting or inventing dependencies',()=>{
 const nodes=['root','a','b','c'].map(id=>node(id)),edges=[{id:'ra',from:'root',to:'a'},{id:'ab',from:'a',to:'b'},{id:'bc',from:'b',to:'c'},{id:'ca',from:'c',to:'a'}]
 const layout=layoutGraph(nodes,edges,{direction:'TB',width:1200,height:700}),routes=routeGraph(layout.nodes,edges)
 assert.equal(layout.nodes.length,4);assert.equal(routes.routes.size,4);assert.equal(routes.unavailable,0)
 assert.ok(Math.max(...layout.nodes.map(n=>n.position.x+CARD_WIDTH))<800)
 assert.ok(Math.max(...layout.nodes.map(n=>n.position.y+CARD_HEIGHT))<700)
 assert.deepEqual([...routes.routes.keys()].sort(),edges.map(e=>e.id).sort())
})

test('expanded npm declarations form a compact grid with distinct routes and no overlapping nodes',()=>{
 const core=['root','routes','model'].map(id=>node(id)),libs=Array.from({length:12},(_,i)=>({...node('lib'+i),type:'library'})),nodes=[...core,...libs]
 const edges=[{id:'a',from:'root',to:'routes'},{id:'b',from:'routes',to:'model'},...libs.map(n=>({id:n.id,from:'root',to:n.id,relationKind:'declared_dependency'}))]
 const layout=layoutGraph(nodes,edges,{width:1400,height:650}),routed=routeGraph(layout.nodes,edges,{direction:layout.direction})
 assert.equal(layout.nodes.length,15);assert.equal(routed.routes.size,14);assert.equal(routed.unavailable,0)
 assert.ok(new Set(layout.nodes.filter(n=>n.type==='library').map(n=>n.position.y)).size>1)
 const width=Math.max(...layout.nodes.map(n=>n.position.x+CARD_WIDTH))-Math.min(...layout.nodes.map(n=>n.position.x));assert.ok(width<2000)
 for(let i=0;i<layout.nodes.length;i++)for(let j=i+1;j<layout.nodes.length;j++){const a=layout.nodes[i].position,b=layout.nodes[j].position;assert.ok(a.x+CARD_WIDTH<=b.x||b.x+CARD_WIDTH<=a.x||a.y+CARD_HEIGHT<=b.y||b.y+CARD_HEIGHT<=a.y)}
})

test('service hubs keep the core layout and all real dependency directions when enabled',()=>{
 const core=['root','a','b','c'].map(id=>node(id)),links=[{id:'ra',from:'root',to:'a'},{id:'ab',from:'a',to:'b'},{id:'bc',from:'b',to:'c'},{id:'cb',from:'c',to:'b'}]
 const base=layoutGraph(core,links,{direction:'LR',width:1200,height:600}),aux={...node('tests','test'),type:'infra'}
 const edges=[...links,...core.map(n=>({id:'test-'+n.id,from:'tests',to:n.id,relationKind:'import'}))]
 const expanded=layoutGraph([...core,aux],edges,{direction:'LR',width:1200,height:600})
 for(const n of base.nodes)assert.deepEqual(expanded.nodes.find(other=>other.id===n.id).position,n.position)
 const routed=routeGraph(expanded.nodes,edges,{direction:'LR'});assert.equal(routed.unavailable,0);assert.equal(routed.routes.size,edges.length)
})
test('original ranks keep connected categories together; unknown has no enclosing frame',()=>{
 const nodes=[node('a','controller'),node('b','service'),node('c'),node('isolated')],edges=[{id:'a-b',from:'a',to:'b'},{id:'b-c',from:'b',to:'c'}]
 const layout=layoutGraph(nodes,edges)
 assert.equal(layout.warning,null);assert.ok(layout.groups.some(g=>g.label==='Backend и API'));assert.equal(layout.groups.some(g=>g.label.includes('определено')),false)
 const positions=new Map(layout.nodes.map(n=>[n.id,n.position]));assert.ok(positions.get('b').y>positions.get('a').y)
 assert.deepEqual(layoutGraph(nodes.map(n=>({...n,role:'module'})),edges).groups,[])
})
test('routes avoid every node, preserve arrows and distinct parallel ports with cycle and self-loop',()=>{
 const nodes=[node('a'),node('b'),node('c'),node('obstacle')].map((n,i)=>({...n,position:[{x:0,y:0},{x:0,y:350},{x:340,y:180},{x:0,y:170}][i]}))
 const edges=[{id:'one',from:'a',to:'b'},{id:'two',from:'a',to:'b'},{id:'back',from:'b',to:'a'},{id:'cross',from:'c',to:'a'},{id:'self',from:'c',to:'c'}]
 const routed=routeGraph(nodes,edges);assert.equal(routed.unavailable,0);assert.equal(routed.routes.size,edges.length)
 const rects=nodes.map(n=>({...n.position,width:CARD_WIDTH,height:CARD_HEIGHT}))
 for(const e of edges){const r=routed.routes.get(e.id),source=nodes.find(n=>n.id===e.from),target=nodes.find(n=>n.id===e.to);assert.equal(r.points[0].y,source.position.y+CARD_HEIGHT);assert.equal(r.points.at(-1).y,target.position.y);for(let i=1;i<r.points.length;i++)assert.ok(segmentClear(r.points[i-1],r.points[i],rects),e.id)}
 assert.notEqual(routed.routes.get('one').sourceHandle,routed.routes.get('two').sourceHandle)
 assert.notDeepEqual(routed.routes.get('one').points,routed.routes.get('two').points)
})
test('large layout and routing remain finite without inventing inter-repository links',()=>{
 const nodes=Array.from({length:100},(_,i)=>node('n'+String(i).padStart(3,'0'))),edges=nodes.slice(1,80).map((n,i)=>({id:'e'+i,from:nodes[i].id,to:n.id,relationKind:i===40?'declared_project_dependency':'import'}))
 const layout=layoutGraph(nodes,edges),routed=routeGraph(layout.nodes,edges)
 assert.equal(layout.warning,null);assert.equal(layout.nodes.length,100);assert.equal(routed.unavailable,0);assert.equal(routed.routes.size,edges.length)
 for(let i=0;i<layout.nodes.length;i++)for(let j=i+1;j<layout.nodes.length;j++){const a=layout.nodes[i].position,b=layout.nodes[j].position;assert.ok(a.x+CARD_WIDTH<=b.x||b.x+CARD_WIDTH<=a.x||a.y+CARD_HEIGHT<=b.y||b.y+CARD_HEIGHT<=a.y)}
 assert.deepEqual(routeGraph(layout.nodes,[...edges].reverse()).routes,routed.routes)
})
test('classification needs observed paths or framework imports; directory is not a service',()=>{
 const nodes=[{...node('docs'),path:'docs',classification:{basis:['docs/readme.md']}},{...node('tools'),path:'utils',classification:{basis:['utils/check.ps1']}},{...node('ui'),path:'ui'},{...node('root'),role:'root',stack:'Python'}]
 const classified=classifyGraphNodes({sourceFiles:[{repo:'ui',path:'ui/main.py',code:'from PySide6 import QtWidgets'}]},nodes)
 assert.deepEqual(classified.map(categoryOf),['docs','tooling','frontend','unknown']);assert.ok(classified.every(n=>n.type==='module'))
 assert.equal(categoryOf({...node('service'),path:'service'}),'unknown')
})
test('potential impact uses reverse reachability, shortest depths, cycles and actual edges only',()=>{
 const graph={nodes:['a','b','c','d','unrelated'].map(id=>node(id)),edges:[{id:'ab',from:'a',to:'b'},{id:'cb',from:'c',to:'b'},{id:'dc',from:'d',to:'c'},{id:'ba',from:'b',to:'a'},{id:'bad',from:'missing',to:'b'}]}
 const r=potentialImpact(graph,'b');assert.equal(r.direct,2);assert.equal(r.transitive,1);assert.equal(r.depths.get('d'),2);assert.equal(r.nodes.length,4);assert.deepEqual(r.edges.map(e=>e.id),['ab','cb','dc','ba']);assert.equal(potentialImpact(graph,'unrelated').nodes.length,1);assert.equal(potentialImpact(graph,'missing').nodes.length,0)
})
test('AI explanations merge only by explicit reference or matching rule/title and proof; sources stay untouched',()=>{
 const original=[{id:'s',title:'TLS',origin:'static',ruleId:'tls',repository:'r',evidence:[{id:'proof',file:'a.js',line:3}],severity:'high'},{id:'ai',title:'TLS',origin:'ai',evidence:[{id:'different-id',file:'a.js',line:3}],description:'Объяснение',severity:'advice'},{id:'other',title:'Other risk',origin:'ai',ruleId:'other',evidence:[{id:'proof',file:'a.js',line:3}]}]
 const before=JSON.stringify(original),r=unifiedReports(original);assert.equal(r.length,2);assert.equal(r[0].aiExplanation.description,'Объяснение');assert.equal(r[0].severity,'high');assert.deepEqual(r[0].aliases,['ai']);assert.equal(JSON.stringify(original),before)
 assert.equal(isSecurityFinding({findingType:'maintainability',origin:'static',title:'Нет тестов'}),false);assert.equal(isSecurityFinding({findingType:'code_quality',origin:'semgrep'}),false);assert.equal(isSecurityFinding({origin:'osv'}),true)
})

test('known tests recommendation merges with tree finding but distinct explicit rules stay independent',()=>{
 const base={id:'tree',origin:'static',repository:'r',commit:'a',ruleId:'repository.tests',title:'Тестовые файлы не найдены в дереве',evidence:[{id:'tree-proof'}]}
 const ai={id:'ai',origin:'ai',repository:'r',commit:'a',ruleId:'ai:recommendation',title:'Уточнить или добавить тесты',evidence:[{id:'tree-proof'}],recommendation:'Добавьте проверку основного сценария'}
 assert.equal(unifiedReports([base,ai]).length,1)
 assert.equal(unifiedReports([base,{...ai,ruleId:'independent-rule',title:base.title}]).length,2)
 assert.equal(unifiedReports([base,{...ai,repository:'other'}]).length,2)
})
test('automatic direction follows available space and horizontal routes use left/right ports',()=>{
 const nodes=['a','b','c'].map(id=>({id,name:id,type:'module'})),edges=[{id:'ab',from:'a',to:'b'},{id:'bc',from:'b',to:'c'}]
 const wide=layoutGraph(nodes,edges,{width:1400,height:400}),narrow=layoutGraph(nodes,edges,{width:350,height:700})
 assert.equal(wide.direction,'LR');assert.equal(narrow.direction,'TB')
 const routes=routeGraph(wide.nodes,edges,{direction:'LR'});assert.equal(routes.unavailable,0)
 const rects=wide.nodes.map(n=>({...n.position,width:CARD_WIDTH,height:CARD_HEIGHT}))
 for(const edge of edges){const r=routes.routes.get(edge.id),source=wide.nodes.find(n=>n.id===edge.from),target=wide.nodes.find(n=>n.id===edge.to);assert.equal(r.points[0].x,source.position.x+CARD_WIDTH);assert.equal(r.points.at(-1).x,target.position.x);for(let i=1;i<r.points.length;i++)assert.ok(segmentClear(r.points[i-1],r.points[i],rects))}
 assert.deepEqual(layoutGraph(nodes,[...edges].reverse(),{width:1400,height:400}),wide)
})
