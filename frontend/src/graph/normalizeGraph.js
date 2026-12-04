import { types } from '../data.js'
import { classifyGraphNodes } from './categories.js'
export const roleNames = { root: 'корень', entrypoint: 'точка входа', router: 'маршруты', controller: 'контроллеры', model: 'модели данных', view: 'представления', static: 'статические ресурсы', service: 'сервисный слой', middleware: 'middleware', config: 'конфигурация', test: 'тесты', ci: 'служебные файлы', library: 'библиотека', module: 'группа файлов', database: 'база данных', external: 'внешняя система' }
export function componentName(node, snapshot = {}) {
  if (!node) return 'Неизвестный компонент'
  for (const name of [node.name, node.label, node.packageName]) if (typeof name === 'string' && name.trim()) return name.trim()
  if (node.role === 'root' || node.path === '.') return snapshot.meta?.repository?.fullName ?? snapshot.repositories?.[0]?.displayName ?? node.id
  if (node.type === 'library') {
    const match = node.description?.match(/^Зависимость\s+([^,]+),\s*объявленная/)
    if (match) return match[1]
  }
  if (node.path && !node.path.startsWith('http')) return node.path.replace(/\/$/, '').split('/').at(-1)
  return snapshot.kind === 'source' || snapshot.meta?.kind === 'real' ? node.id.replace(/-[a-f0-9]{6,8}$/, '') : node.id
}
export function normalizeGraph(snapshot) {
  const real = snapshot.kind === 'source' || snapshot.meta?.kind === 'real'
  const legacyRoles = { routes: 'router', routers: 'router', controllers: 'controller', models: 'model', entities: 'model', views: 'view', templates: 'view', public: 'static', static: 'static', assets: 'static', services: 'service', middleware: 'middleware', config: 'config', tests: 'test', test: 'test', '.github': 'ci' }
  const nodes = snapshot.nodes.map((node) => {
    const oldDirectory = real && node.type === 'library' && node.path && !node.packageName && !node.description?.startsWith('Зависимость ')
    let type = oldDirectory ? 'module' : types[node.type] ? node.type : 'module'
    const inferred = real && !node.role ? node.path === '.' || node.id === snapshot.repositories?.[0]?.entryNode ? 'root' : node.path?.toLowerCase().split('/').map((part) => legacyRoles[part]).find(Boolean) : null
    const role = roleNames[node.role] ? node.role : node.role ? 'module' : inferred ?? (type === 'library' ? 'library' : 'module')
    if (oldDirectory && ['view', 'static'].includes(role)) type = 'frontend'
    return { ...node, name: componentName(node, snapshot), type, role }
  })
  const ids = new Set(nodes.map((n) => n.id))
  const edges = snapshot.edges.filter((e) => ids.has(e.from) && ids.has(e.to)).map((edge) => ({ ...edge, relationKind: ['import', 'declared_dependency','declared_project_dependency'].includes(edge.relationKind) ? edge.relationKind : edge.evidence?.file?.endsWith('package.json') && nodes.find((n) => n.id === edge.to)?.type === 'library' ? 'declared_dependency' : 'unknown' }))
  return { nodes:classifyGraphNodes(snapshot,nodes), edges }
}
