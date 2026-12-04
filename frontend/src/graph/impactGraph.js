// Reverse reachability: A -> B means A depends on B. No inferred edges added.
export function potentialImpact(graph,selected) {
  const ids=new Set(graph.nodes.map(n=>n.id)), depths=new Map(), incoming=new Map()
  for(const e of graph.edges){if(!ids.has(e.from)||!ids.has(e.to))continue;if(!incoming.has(e.to))incoming.set(e.to,[]);incoming.get(e.to).push(e.from)}
  const queue=ids.has(selected)?[[selected,0]]:[]
  for(let i=0;i<queue.length;i++){const [id,depth]=queue[i];if(depths.has(id))continue;depths.set(id,depth);for(const source of incoming.get(id)??[])queue.push([source,depth+1])}
  return {depths,nodes:graph.nodes.filter(n=>depths.has(n.id)),edges:graph.edges.filter(e=>depths.has(e.from)&&depths.has(e.to)),direct:[...depths.values()].filter(d=>d===1).length,transitive:[...depths.values()].filter(d=>d>1).length}
}
