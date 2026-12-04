export function projectGraph(graph, { libraries = 'grouped', service = false, weak = true } = {}) {
  const nodes = graph.nodes.filter((n) => service || !['test', 'ci', 'config'].includes(n.role))
  const ids = new Set(nodes.map((n) => n.id))
  let edges = graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to) && (weak || (e.confidence ?? 1) >= 0.7))
  if (libraries === 'all') return { nodes, edges, aggregated: 0, hidden: graph.nodes.length - nodes.length }
  if (libraries === 'hidden') {
    const visible = nodes.filter((n) => n.type !== 'library'); const visibleIds = new Set(visible.map((n) => n.id))
    return { nodes: visible, edges: edges.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to)), aggregated: 0, hidden: graph.nodes.length - visible.length }
  }
  const eligible = new Set(nodes.filter((n) => n.type === 'library' && edges.some((e) => e.to === n.id && e.relationKind === 'declared_dependency') && edges.filter((e) => e.to === n.id || e.from === n.id).every((e) => e.to === n.id && e.relationKind === 'declared_dependency')).map((n) => n.id))
  const groups = new Map()
  for (const edge of edges.filter((e) => eligible.has(e.to))) {
    if (!groups.has(edge.from)) groups.set(edge.from, { packages: [], edgeIds: [] })
    const group = groups.get(edge.from)
    if (!group.packages.some((n) => n.id === edge.to)) group.packages.push(nodes.find((n) => n.id === edge.to))
    group.edgeIds.push(edge.id)
  }
  const projected = nodes.filter((n) => !eligible.has(n.id))
  edges = edges.filter((e) => !eligible.has(e.to))
  for (const [ownerId, group] of groups) {
    const id = `view:deps:${ownerId}`
    projected.push({ id, name: `npm-зависимости, ${group.packages.length} на карте`, type: 'library', role: 'library', synthetic: true, ownerId, ...group })
    edges.push({ id: `view:edge:${ownerId}`, from: ownerId, to: id, synthetic: true, relationKind: 'declared_dependency', type: 'shared', confidence: 1, originalEdgeIds: group.edgeIds })
  }
  return { nodes: projected, edges, aggregated: eligible.size, hidden: graph.nodes.length - nodes.length }
}
