import dagre from '@dagrejs/dagre'
import { categoryOf, categoryLabels } from './categories.js'
export const CARD_WIDTH = 216
export const CARD_HEIGHT = 84

// Original Dagre ranks across functional boundaries, with compound categories.
export function layoutGraph(nodes,edges,options={}) {
  if(options.direction && options.direction!=='auto')return layoutPrepared(nodes,edges,options)
  if(!options.width||!options.height)return layoutPrepared(nodes,edges,{...options,direction:'TB'})
  const candidates=['TB','LR'].map(direction=>layoutPrepared(nodes,edges,{...options,direction}))
  const score=layout=>{
    if(!layout.nodes.length)return 0
    const xs=layout.nodes.map(n=>n.position.x),ys=layout.nodes.map(n=>n.position.y)
    return Math.min(options.width/(Math.max(...xs)-Math.min(...xs)+CARD_WIDTH+48),options.height/(Math.max(...ys)-Math.min(...ys)+CARD_HEIGHT+48))
  }
  return score(candidates[1])>score(candidates[0])*1.05?candidates[1]:candidates[0]
}
const overlaps=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y
export function visibleCategoryFrames(groups,nodes) {
  return groups.filter(g=>!nodes.some(n=>!g.members?.includes(n.id)&&overlaps(g,{...n.position,width:CARD_WIDTH,height:CARD_HEIGHT}))&&!groups.some(other=>other.id!==g.id&&overlaps(g,other)))
}
function layoutPrepared(nodes,edges,options) {
  const auxiliary=nodes.filter(n=>['test','ci','config'].includes(n.role))
  if(auxiliary.length&&auxiliary.length<nodes.length){
    const ids=new Set(auxiliary.map(n=>n.id))
    const core=layoutPrepared(nodes.filter(n=>!ids.has(n.id)),edges.filter(e=>!ids.has(e.from)&&!ids.has(e.to)),options)
    return appendGrid(core,auxiliary,options,'category-frame-auxiliary','Служебные компоненты',1)
  }
  const leaves=nodes.filter(n=>{
    if(n.type!=='library')return false
    const links=edges.filter(e=>e.from===n.id||e.to===n.id)
    return links.length===1 && ['declared_dependency','declared_project_dependency'].includes(links[0].relationKind)
  }).sort((a,b)=>a.id.localeCompare(b.id))
  if(leaves.length<5)return layoutDirected(nodes,edges,options)
  const removed=new Set(leaves.map(n=>n.id)),core=layoutDirected(nodes.filter(n=>!removed.has(n.id)),edges.filter(e=>!removed.has(e.from)&&!removed.has(e.to)),options)
  if(!core.nodes.length)return layoutDirected(nodes,edges,options)
  return appendGrid(core,leaves,options,'category-frame-npm-declarations','npm-зависимости, декларации',2)
}
function appendGrid(core,leaves,options,id,label,minCols) {
  const right=Math.max(...core.nodes.map(n=>n.position.x+CARD_WIDTH),...core.groups.map(g=>g.x+g.width)),bottom=Math.max(...core.nodes.map(n=>n.position.y+CARD_HEIGHT),...core.groups.map(g=>g.y+g.height))
  const candidates=[]
  for(let cols=minCols;cols<=Math.min(4,leaves.length);cols++)for(const beside of [true,false]){
    const x=beside?right+96:48,y=beside?48:bottom+96
    const packed=leaves.map((n,i)=>({...n,position:{x:x+(i%cols)*(CARD_WIDTH+48),y:y+Math.floor(i/cols)*(CARD_HEIGHT+48)}}))
    const all=[...core.nodes,...packed],group={id,label,members:leaves.map(n=>n.id),x:x-24,y:y-40,width:Math.min(cols,leaves.length)*(CARD_WIDTH+48),height:Math.ceil(leaves.length/cols)*(CARD_HEIGHT+48)+16}
    const width=Math.max(...all.map(n=>n.position.x+CARD_WIDTH))+48,height=Math.max(...all.map(n=>n.position.y+CARD_HEIGHT))+48
    candidates.push({nodes:all.sort((a,b)=>a.id.localeCompare(b.id)),groups:visibleCategoryFrames([...core.groups,group],all),direction:options.direction,warning:core.warning,score:Math.min((options.width||1200)/width,(options.height||700)/height)})
  }
  const {score,...best}=candidates.sort((a,b)=>b.score-a.score)[0]
  return best
}
function cyclicLayout(local,edges,options) {
  const topology=new dagre.graphlib.Graph().setDefaultEdgeLabel(()=>({}))
  local.forEach(n=>topology.setNode(n.id));edges.forEach(e=>topology.setEdge(e.from,e.to))
  const components=dagre.graphlib.alg.tarjan(topology)
  if(!components.some(c=>c.length>1))return null
  const graph=new dagre.graphlib.Graph({multigraph:true}).setDefaultEdgeLabel(()=>({})),membership=new Map(),blocks=[]
  graph.setGraph({rankdir:options.direction??'TB',ranksep:90,nodesep:48,marginx:24,marginy:24})
  components.sort((a,b)=>a.slice().sort()[0].localeCompare(b.slice().sort()[0])).forEach((ids,index)=>{
    ids.sort();const columns=ids.length===1?1:Math.ceil(Math.sqrt(ids.length)),rows=Math.ceil(ids.length/columns),padding=ids.length===1?0:24
    const block={id:`scc-${index}`,members:ids,columns,padding,width:columns*CARD_WIDTH+(columns-1)*48+padding*2,height:rows*CARD_HEIGHT+(rows-1)*48+padding*2}
    ids.forEach(id=>membership.set(id,block.id));blocks.push(block);graph.setNode(block.id,{width:block.width,height:block.height})
  })
  for(const edge of edges)if(membership.get(edge.from)!==membership.get(edge.to))graph.setEdge(membership.get(edge.from),membership.get(edge.to),{},edge.id)
  dagre.layout(graph)
  const byId=new Map(local.map(n=>[n.id,n])),nodes=[]
  for(const block of blocks){const p=graph.node(block.id),x=p.x-block.width/2+block.padding,y=p.y-block.height/2+block.padding;block.members.forEach((id,i)=>nodes.push({...byId.get(id),position:{x:x+(i%block.columns)*(CARD_WIDTH+48),y:y+Math.floor(i/block.columns)*(CARD_HEIGHT+48)}}))}
  return {nodes,groups:[],width:graph.graph().width,height:graph.graph().height}
}
function layoutDirected(nodes, edges, options = {}) {
  const sorted = [...nodes].sort((a,b) => a.id.localeCompare(b.id))
  if (!sorted.length) return { nodes: [], groups: [], warning: null }
  const ids = new Set(sorted.map(n=>n.id)), valid = edges.filter(e=>ids.has(e.from)&&ids.has(e.to)).sort((a,b)=>a.id.localeCompare(b.id))
  const adjacent = new Map(sorted.map(n=>[n.id,[]]))
  for(const e of valid){adjacent.get(e.from).push(e.to);adjacent.get(e.to).push(e.from)}
  const remaining = new Set(ids), pieces=[]
  while(remaining.size){const todo=[remaining.values().next().value], members=[];while(todo.length){const id=todo.pop();if(!remaining.delete(id))continue;members.push(id);todo.push(...adjacent.get(id))}pieces.push(new Set(members))}
  try {
    const chunks=pieces.map((members,index)=>{
      const local=sorted.filter(n=>members.has(n.id)),localEdges=valid.filter(e=>members.has(e.from))
      const cyclic=cyclicLayout(local,localEdges,options)
      if(cyclic)return cyclic
      const graph=new dagre.graphlib.Graph({multigraph:true,compound:true}).setDefaultEdgeLabel(()=>({}))
      graph.setGraph({rankdir:options.direction??'TB',ranksep:90,nodesep:48,edgesep:20,marginx:24,marginy:24})
      const counts=new Map()
      for(const n of local){const category=categoryOf(n);counts.set(category,(counts.get(category)??0)+1);graph.setNode(n.id,{width:CARD_WIDTH,height:CARD_HEIGHT})}
      const groups=[]
      for(const [category,count] of counts){
        if(category==='unknown'||count<2)continue
        const id=`category-frame-${index}-${category}`
        graph.setNode(id,{label:categoryLabels[category],clusterLabelPos:'top'})
        for(const n of local.filter(n=>categoryOf(n)===category))graph.setParent(n.id,id)
        groups.push({id,label:categoryLabels[category]})
      }
      for(const e of valid.filter(e=>members.has(e.from)))graph.setEdge(e.from,e.to,{},e.id)
      dagre.layout(graph)
      const positioned=local.map(n=>{const p=graph.node(n.id);if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error('Invalid layout');return {...n,position:{x:p.x-CARD_WIDTH/2,y:p.y-CARD_HEIGHT/2}}})
      return {nodes:positioned,groups:groups.map(g=>{const p=graph.node(g.id);return {...g,members:graph.children(g.id),x:p.x-p.width/2,y:p.y-p.height/2,width:p.width,height:p.height}}),width:graph.graph().width,height:graph.graph().height}
    }).sort((a,b)=>b.height-a.height||a.nodes[0].id.localeCompare(b.nodes[0].id))
    // Pack independent islands; never split a connected component by category.
    const bins=Array.from({length:Math.min(chunks.some(c=>c.height>400)?2:3,chunks.length)},()=>({width:0,height:0,items:[]}))
    for(const chunk of chunks){const bin=bins.reduce((best,b)=>b.height<best.height?b:best);bin.items.push({...chunk,y:bin.height});bin.height+=chunk.height+40;bin.width=Math.max(bin.width,chunk.width)}
    const arrangements=[];let x=0;const columns=[]
    for(const bin of bins){for(const c of bin.items)columns.push({...c,x,y:c.y});x+=bin.width+48}
    arrangements.push(columns)
    const maxWidth=Math.max(...chunks.map(c=>c.width)),area=chunks.reduce((total,c)=>total+(c.width+48)*(c.height+40),0),aspect=(options.width||1200)/(options.height||700)
    for(const limit of [maxWidth,Math.max(maxWidth,Math.sqrt(area*aspect))]){
      const shelves=[];let x=0,y=0,rowHeight=0
      for(const chunk of chunks){if(x&&x+chunk.width>limit){x=0;y+=rowHeight+40;rowHeight=0}shelves.push({...chunk,x,y});x+=chunk.width+48;rowHeight=Math.max(rowHeight,chunk.height)}
      arrangements.push(shelves)
    }
    const arrangementScore=items=>Math.min((options.width||1200)/Math.max(...items.map(c=>c.x+c.width)),(options.height||700)/Math.max(...items.map(c=>c.y+c.height)))
    const chosen=arrangements.sort((a,b)=>arrangementScore(b)-arrangementScore(a))[0],positioned=[],groups=[]
    for(const c of chosen){positioned.push(...c.nodes.map(n=>({...n,position:{x:n.position.x+c.x,y:n.position.y+c.y}})));groups.push(...c.groups.map(g=>({...g,x:g.x+c.x,y:g.y+c.y})))}
    return {nodes:positioned.sort((a,b)=>a.id.localeCompare(b.id)),groups:visibleCategoryFrames(groups,positioned),warning:null,direction:options.direction??'TB'}
  }catch{return {nodes:sorted.map((n,i)=>({...n,position:{x:(i%4)*280+24,y:Math.floor(i/4)*180+24}})),groups:[],warning:'Авто-layout недоступен; использована безопасная сетка.'}}
}
