import { CARD_WIDTH, CARD_HEIGHT } from './graphLayout.js'

class Heap {
  items=[]
  push(value){let i=this.items.length;this.items.push(value);while(i){const p=(i-1)>>1;if(this.items[p].f<=value.f)break;this.items[i]=this.items[p];i=p}this.items[i]=value}
  pop(){const first=this.items[0],last=this.items.pop();if(this.items.length){let i=0;while(i*2+1<this.items.length){let child=i*2+1;if(child+1<this.items.length&&this.items[child+1].f<this.items[child].f)child++;if(this.items[child].f>=last.f)break;this.items[i]=this.items[child];i=child}this.items[i]=last}return first}
}
export function segmentClear(a,b,rects) {
  return !rects.some(r=>a.x===b.x ? a.x>r.x&&a.x<r.x+r.width&&Math.max(a.y,b.y)>r.y&&Math.min(a.y,b.y)<r.y+r.height : a.y===b.y ? a.y>r.y&&a.y<r.y+r.height&&Math.max(a.x,b.x)>r.x&&Math.min(a.x,b.x)<r.x+r.width : true)
}
export function routeGraph(nodes,edges,{direction='TB'}={}) {
  const horizontal=direction==='LR'
  const byId=new Map(nodes.map(n=>[n.id,n])), valid=edges.filter(e=>byId.has(e.from)&&byId.has(e.to)).sort((a,b)=>a.id.localeCompare(b.id))
  const ports=new Map(nodes.map(n=>[n.id,{source:[],target:[]}]))
  for(const n of nodes){
    for(const [kind,field,other] of [['source','from','to'],['target','to','from']]){
      const axis=horizontal?'y':'x'
      const links=valid.filter(e=>e[field]===n.id).sort((a,b)=>byId.get(a[other]).position[axis]-byId.get(b[other]).position[axis]||a.id.localeCompare(b.id))
      ports.get(n.id)[kind]=links.map((e,i)=>({id:`${kind}-${e.id}`,edgeId:e.id,offset:(horizontal?CARD_HEIGHT:CARD_WIDTH)*(i+1)/(links.length+1)}))
    }
  }
  const rects=nodes.map(n=>({x:n.position.x-10,y:n.position.y-10,width:CARD_WIDTH+20,height:CARD_HEIGHT+20}))
  const xs=new Set(),ys=new Set(),endpoints=new Map()
  for(const n of nodes){xs.add(n.position.x-18);xs.add(n.position.x+CARD_WIDTH+18);ys.add(n.position.y-18);ys.add(n.position.y+CARD_HEIGHT+18)}
  for(const e of valid){const s=byId.get(e.from),t=byId.get(e.to),sp=ports.get(e.from).source.find(p=>p.edgeId===e.id),tp=ports.get(e.to).target.find(p=>p.edgeId===e.id);const start=horizontal?{x:s.position.x+CARD_WIDTH,y:s.position.y+sp.offset}:{x:s.position.x+sp.offset,y:s.position.y+CARD_HEIGHT},end=horizontal?{x:t.position.x,y:t.position.y+tp.offset}:{x:t.position.x+tp.offset,y:t.position.y};xs.add(start.x);xs.add(end.x);ys.add(start.y);ys.add(end.y);endpoints.set(e.id,{start,end,sourceHandle:sp.id,targetHandle:tp.id})}
  const X=[...xs].sort((a,b)=>a-b),Y=[...ys].sort((a,b)=>a-b),width=X.length
  const xIndex=new Map(X.map((v,i)=>[v,i])),yIndex=new Map(Y.map((v,i)=>[v,i])),clear=new Map(),used=new Map(),routes=new Map()
  const point=index=>({x:X[index%width],y:Y[Math.floor(index/width)]})
  const segmentKey=(a,b)=>a<b?`${a}:${b}`:`${b}:${a}`
  let unavailable=0
  for(const e of valid){
    const data=endpoints.get(e.id),a=horizontal?{x:data.start.x+18,y:data.start.y}:{x:data.start.x,y:data.start.y+18},b=horizontal?{x:data.end.x-18,y:data.end.y}:{x:data.end.x,y:data.end.y-18}
    const start=yIndex.get(a.y)*width+xIndex.get(a.x),goal=yIndex.get(b.y)*width+xIndex.get(b.x),heap=new Heap(),cost=new Map([[start*3,0]]),prior=new Map()
    heap.push({state:start*3,f:Math.abs(a.x-b.x)+Math.abs(a.y-b.y),g:0})
    let found=null,expanded=0
    while(heap.items.length&&expanded++<60000){
      const current=heap.pop();if(cost.get(current.state)!==current.g)continue
      const index=Math.floor(current.state/3),direction=current.state%3
      if(index===goal){found=current.state;break}
      const x=index%width,y=Math.floor(index/width),neighbors=[]
      if(x)neighbors.push([index-1,1]);if(x+1<X.length)neighbors.push([index+1,1]);if(y)neighbors.push([index-width,2]);if(y+1<Y.length)neighbors.push([index+width,2])
      for(const [next,dir] of neighbors){const key=segmentKey(index,next);if(!clear.has(key))clear.set(key,segmentClear(point(index),point(next),rects));if(!clear.get(key))continue
        const p=point(index),q=point(next),g=current.g+Math.abs(p.x-q.x)+Math.abs(p.y-q.y)+(direction&&direction!==dir?24:0)+(used.get(key)??0)*18,state=next*3+dir
        if(g>=(cost.get(state)??Infinity))continue
        cost.set(state,g);prior.set(state,current.state);heap.push({state,g,f:g+Math.abs(q.x-b.x)+Math.abs(q.y-b.y)})
      }
    }
    if(found===null){unavailable++;routes.set(e.id,{...data,points:[]});continue}
    const indices=[];for(let state=found;state!==undefined;state=prior.get(state))indices.push(Math.floor(state/3));indices.reverse()
    for(let i=1;i<indices.length;i++){const key=segmentKey(indices[i-1],indices[i]);used.set(key,(used.get(key)??0)+1)}
    const raw=[data.start,...indices.map(point),data.end],points=raw.filter((p,i)=>!i||i===raw.length-1||!((raw[i-1].x===p.x&&p.x===raw[i+1].x)||(raw[i-1].y===p.y&&p.y===raw[i+1].y)))
    routes.set(e.id,{...data,points})
  }
  return {ports,routes,unavailable}
}
export const pathFor = points => points.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' ')
