import { limits } from '../config/analysis.config.js'
export function validateSnapshot(snapshot) {
  for (const key of ['nodes', 'edges', 'repositories', 'reports', 'documents', 'sourceFiles', 'stats', 'reviewNotes', 'centralComponents', 'examples']) if (!Array.isArray(snapshot[key])) throw new Error(`Invalid snapshot array: ${key}`)
  const ids = new Set(snapshot.nodes.map((n) => n.id)), sourceIds = new Set(snapshot.sourceFiles.map((f) => f.id)), documentIds = new Set(snapshot.documents.map((d) => d.id))
  if (ids.size !== snapshot.nodes.length || !ids.size || snapshot.nodes.length > limits.nodes || snapshot.edges.length > limits.edges) throw new Error('Invalid graph size or IDs')
  const types = ['module', 'service', 'frontend', 'database', 'topic', 'external', 'library', 'infra']
  for (const node of snapshot.nodes) if (!/^[a-z0-9_-]+$/.test(node.id) || !types.includes(node.type) || !Number.isFinite(node.x) || !Number.isFinite(node.y) || node.health !== undefined) throw new Error('Invalid real component')
  if (new Set(snapshot.edges.map((e) => e.id)).size !== snapshot.edges.length) throw new Error('Duplicate edge ID')
  for (const e of snapshot.edges) if (!ids.has(e.from) || !ids.has(e.to) || !e.evidence || e.evidence.line < 1 || !snapshot.evidence.some((proof) => proof.id === e.evidence.id)) throw new Error('Invalid graph evidence')
  for (const report of snapshot.reports) if (!report.affected.every((id) => ids.has(id)) || !['critical', 'high', 'medium', 'advice'].includes(report.severity)) throw new Error('Invalid finding')
  for (const file of snapshot.sourceFiles) if (!ids.has(file.repo) || (file.documentId && !documentIds.has(file.documentId)) || (file.dependencies ?? []).some((id) => !sourceIds.has(id))) throw new Error('Invalid source reference')
  for (const doc of snapshot.documents) if (!doc.nodes.every((id) => ids.has(id))) throw new Error('Invalid document reference')
  if (Buffer.byteLength(JSON.stringify(snapshot)) > limits.snapshotBytes) throw new Error('Snapshot exceeds size budget')
  return snapshot
}
