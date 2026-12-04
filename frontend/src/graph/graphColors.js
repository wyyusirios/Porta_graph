import { types } from '../data.js'
import { categoryOf,categoryLabels } from './categories.js'
export const riskLabels = { critical: 'Критический риск', high: 'Высокий риск', medium: 'Средний риск', advice: 'Рекомендация' }

export const typeColors = { database: '#4ade80', service: '#38bdf8', frontend: '#f472b6', topic: '#a78bfa', external: '#fb923c', library: '#a1a1aa', infra: '#2dd4bf', module: '#93c5fd' }
export const categoryColors = {database:typeColors.database,backend:typeColors.service,frontend:typeColors.frontend,messaging:typeColors.topic,external:typeColors.external,library:typeColors.library,infra:typeColors.infra,auth:'#fb923c',payments:'#fbbf24',docs:'#b4b4b4',tooling:'#93c5fd',scripts:'#c4b5fd',network:'#38bdf8',unknown:'#606060'}
export const riskColors = { critical: '#F87171', high: '#FB923C', medium: '#FBBF24', advice: '#38BDF8', checked: '#4ADE80', none: '#606060' }
const priorities = ['critical', 'high', 'medium', 'advice']
export function reportsForNode(node, reports = []) {
  const ids = new Set(node.synthetic ? (node.packages ?? []).map((pkg) => pkg.id) : [node.id])
  return reports.filter((report) => !['REJECTED','FIXED'].includes(report.status) && [report.node, ...(report.affected ?? [])].some((id) => ids.has(id)))
}
export function graphVisuals(nodes, reports = [], mode = 'types', snapshot = {}) {
  return new Map(nodes.map((node) => {
    const findings = reportsForNode(node, reports)
    const root = snapshot.repositories?.find(r => node.id === (r.entryNode ?? r.id) || node.id.startsWith((r.entryNode ?? r.id)+'-'))
    const files = snapshot.fileInventory?.filter(f => f.repository === root?.displayName && (node.role === 'root' || node.path && f.path.startsWith(node.path+'/')) && ['checked','read_only','error','limited'].includes(f.status)) ?? []
    const checked = files.length > 0 && files.every(f => f.status === 'checked') && !node.synthetic && node.type !== 'library'
    const risk = priorities.find((level) => findings.some((report) => report.severity === level)) ?? (checked ? 'checked' : 'none')
    const category=categoryOf(node)
    const label = mode === 'risks' ? (riskLabels[risk] ?? (risk === 'checked' ? 'Проверено доступным набором' : 'Недостаточно данных')) : categoryLabels[category]
    return [node.id, { color: mode === 'risks' ? riskColors[risk] : categoryColors[category], label, risk, count: findings.length, potential: findings.some(r => r.status !== 'CONFIRMED') }]
  }))
}
