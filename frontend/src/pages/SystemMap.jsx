import { activeProject } from '../navigation.js'
import { useEffect, useMemo, useState } from 'react'
import { relationLabels } from '../data.js'
import { HealthDetails } from '../components/Health.jsx'
import { useWorkspaceData } from '../workspaceData.js'
import { normalizeGraph } from '../graph/normalizeGraph.js'
import { projectGraph } from '../graph/graphProjection.js'
import { GraphCanvas } from '../graph/GraphCanvas.jsx'
import { graphVisuals, categoryColors, riskColors, riskLabels, reportsForNode } from '../graph/graphColors.js'
import { categoryOf, categoryLabels } from '../graph/categories.js'
import {graphStateKey} from '../graph/graphState.js'

const relationName = (edge) => edge.relationKind === 'declared_project_dependency' ? 'предполагаемая зависимость пакетов' : edge.relationKind === 'import' ? 'импорт' : edge.relationKind === 'declared_dependency' ? 'декларация пакета' : relationLabels[edge.type] ?? 'связь'
function Relations({ label, links, outgoing, names }) {
  return <section className="panel-section"><h3>{label}: {links.length}</h3>
    {links.length ? <ul className="line-list dependency-list">{links.map((edge) => {
      const id = outgoing ? edge.to : edge.from
      return <li key={edge.id}><a href={`#/map/${id}`}>{names.get(id)?.name ?? id}</a><span>{relationName(edge)}</span></li>
    })}</ul> : <p>Нет наблюдаемых связей.</p>}
    {outgoing && links.some(e=>e.evidence) && <details className="quiet-details relation-evidence"><summary>Источники связей</summary>{links.filter(e=>e.evidence).map(edge=><div key={edge.id} className="source-evidence">{edge.evidence.file&&<p>{edge.evidence.file}{edge.evidence.line?`:${edge.evidence.line}`:''}</p>}{edge.evidence.code&&<pre>{edge.evidence.code}</pre>}{edge.evidence.basis&&<p>{edge.evidence.basis}</p>}{/^https:\/\/github\.com\//.test(edge.evidenceUrl??edge.evidence.url??'')&&<a className="text-link" href={edge.evidenceUrl??edge.evidence.url} target="_blank" rel="noreferrer">Открыть исходник ↗</a>}</div>)}</details>}
  </section>
}
function NodePanel({ node, graph, confirmed, onConfirm, onExpand }) {
  const snapshot = useWorkspaceData()
  const { sourceFiles, reports = [] } = snapshot
  if (!node) return null
  if (node.synthetic) return <aside className="node-panel" aria-label="Группа зависимостей"><h2>{node.name}</h2><p>Показаны только пакеты, представленные в этом снимке, а не все зависимости проекта.</p>
    <button className="button" onClick={onExpand}>Раскрыть библиотеки</button><ul className="line-list">{node.packages.map((pkg) => <li key={pkg.id}><a href={`#/map/${pkg.id}`}>{pkg.name}</a><span>{pkg.version}, {pkg.dependencyKind ?? 'объявлено'}</span><p>{pkg.declaredIn?.join(', ')}</p></li>)}</ul><p>Агрегировано деклараций: {node.edgeIds.length}.</p></aside>
  const names = new Map(graph.nodes.map((n) => [n.id, n]))
  const repository = snapshot.repositories.find(r => node.id === (r.entryNode ?? r.id) || node.id.startsWith((r.entryNode ?? r.id)+'-'))
  const visual = graphVisuals([node],reports,'risks',snapshot).get(node.id)
  return <aside className="node-panel" id="node-details" tabIndex={-1} aria-label="Выбранный компонент">
    <div className="panel-section node-overview"><span className="label">{categoryLabels[categoryOf(node)]}</span><h2>{node.name}</h2>
      {node.path&&node.path!=='.'&&<p className="small muted">Путь: {node.path}</p>}
      {repository?.displayName!==node.name&&repository?.displayName&&<p className="small">Репозиторий: {repository.displayName}</p>}
      {node.stack&&<p className="small">Технологии: {node.stack}</p>}
      <p className="small" style={{color:riskColors[visual.risk]}}>{visual.label}{visual.potential?' (требует проверки)':''}</p>
      {node.packageName&&<p className="small">Пакет: {node.packageName} {node.version}</p>}
    </div>
    <div className="node-actions"><a className="button primary" href={`#/findings/${node.id}`}>Отчёты →</a>
      <a className="button" href={`#/assistant/${node.id}/explain`}>Объяснить с ИИ →</a>
      {sourceFiles.some((file) => file.repo === node.id) ? <a className="button" href={`#/source/${node.id}`}>Исходный код →</a> : <p className="small">Фрагменты кода не вошли в выборку.</p>}
      <button className="button" onClick={() => onConfirm(node.id)} disabled={confirmed.has(node.id)}>{confirmed.has(node.id) ? '✓ подтверждено' : 'Подтвердить'}</button>
    </div>
    {node.health !== undefined && <HealthDetails score={node.health} issues={node.issues} />}
    {!!reportsForNode(node,reports).length && <section className="panel-section"><h3>Проблемы</h3>{reportsForNode(node, reports).length ? <ul className="line-list report-list">{reportsForNode(node, reports).map((report) => <li key={report.id}><span style={{ color: riskColors[report.severity] }}>{riskLabels[report.severity] ?? 'Приоритет не указан'}</span><a className="text-link" href={`#/findings/${report.id}`}>{report.title}</a></li>)}</ul> : null}</section>}
    <Relations label="Зависит от" links={graph.edges.filter((e) => e.from === node.id)} outgoing names={names} />
    <Relations label="Зависят от него" links={graph.edges.filter((e) => e.to === node.id)} names={names} />
    <details className="quiet-details component-details"><summary>Данные компонента</summary>
      {node.description&&<p>{node.description}</p>}
      {node.aiDescription&&<p>Описание ИИ: {node.aiDescription}</p>}
      {node.classification&&<p>{node.classification.note}{node.classification.basis?.length?` Основание: ${node.classification.basis.join(', ')}`:''}</p>}
      {!!node.categoryBasis?.length&&<p>Категория: {node.categoryBasis.join('; ')}</p>}
      {node.declaredIn?.length>0&&<p>Объявлен в: {node.declaredIn.join(', ')}</p>}
      <p className="small muted">ID: {node.id}</p>
    </details>
  </aside>
}
export function MapFilters({ showWeak, onToggleWeak }) {
  const { edges } = useWorkspaceData()
  return edges.some((edge) => edge.confidence < 0.7) ? <label className="map-filter"><input type="checkbox" checked={showWeak} onChange={(e) => onToggleWeak(e.target.checked)} />неуверенные связи</label> : null
}
export function SystemMap({ selectedId, showWeak = true, confirmed, onConfirm, analysis, analysisAge }) {
  const snapshot = useWorkspaceData()
  const graph = useMemo(() => normalizeGraph(snapshot), [snapshot.nodes, snapshot.edges])
  const preferenceKey=graphStateKey(activeProject()??'local','map-controls',JSON.stringify(snapshot.commits??snapshot.meta?.commitSha??''))
  const [preferences]=useState(()=>{try{const p=JSON.parse(window.localStorage.getItem(preferenceKey));return p&&typeof p==='object'?p:{}}catch{return {}}})
  const [libraries, setLibraries] = useState(['all','grouped','hidden'].includes(preferences.libraries)?preferences.libraries:snapshot.kind === 'source' || snapshot.meta?.kind === 'real' ? 'grouped' : 'all')
  const [service, setService] = useState(preferences.service===true)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState(null)
  const [notice, setNotice] = useState('')
  const [focusId, setFocusId] = useState(null)
  const [colorMode, setColorMode] = useState(preferences.colorMode==='risks'?'risks':'types')
  const [inspectorOpen,setInspectorOpen]=useState(true)
  const [category, setCategory] = useState(categoryLabels[preferences.category]?preferences.category:''), [riskFilter,setRiskFilter] = useState(riskColors[preferences.riskFilter]?preferences.riskFilter:'')
  useEffect(()=>{try{window.localStorage.setItem(preferenceKey,JSON.stringify({libraries,service,colorMode,category,riskFilter}))}catch{}},[preferenceKey,libraries,service,colorMode,category,riskFilter])
  const baseProjection = useMemo(() => projectGraph(graph, { libraries, service, weak: showWeak }), [graph, libraries, service, showWeak])
  const projection = useMemo(() => {
    const risks = graphVisuals(baseProjection.nodes,snapshot.reports,'risks',snapshot)
    const nodes = baseProjection.nodes.filter(n => (!category || categoryOf(n) === category) && (!riskFilter || risks.get(n.id).risk === riskFilter)), ids = new Set(nodes.map(n => n.id))
    return {...baseProjection,nodes,edges:baseProjection.edges.filter(e => ids.has(e.from) && ids.has(e.to))}
  }, [baseProjection, category, riskFilter, snapshot.reports, snapshot.fileInventory])
  const visuals = useMemo(() => graphVisuals(projection.nodes, snapshot.reports, colorMode, snapshot), [projection, snapshot.reports, colorMode, snapshot.fileInventory])

  const selected = graph.nodes.find((n) => n.id === selectedId)
  useEffect(() => {
    if (!selected) return
    setInspectorOpen(true)

    if (category && categoryOf(selected) !== category) setCategory('')
    if (riskFilter && graphVisuals([selected],snapshot.reports,'risks',snapshot).get(selected.id).risk !== riskFilter) setRiskFilter('')
    setGroup(null)
    if (selected.type === 'library' && libraries !== 'all') { setLibraries('all'); setNotice('Библиотеки раскрыты для выбранного компонента.') }
    if (['test', 'ci', 'config'].includes(selected.role) && !service) { setService(true); setNotice('Служебные компоненты раскрыты для выбранного узла.') }
  }, [selectedId])
  function search(event) {
    event.preventDefault()
    const match = graph.nodes.find((n) => `${n.name} ${n.path ?? ''} ${n.packageName ?? ''} ${n.role} ${n.id} ${n.type}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    if (match) { window.location.hash = `/map/${match.id}`; setFocusId({ id: match.id, nonce: Date.now() }) }
    else setNotice('Совпадений нет.')
  }
  return <div className="map-layout map-workbench">
    <section className="map-content" aria-label="Холст карты">
      <div className="architecture-toolbar">
        <div className="map-settings-filters" aria-label="Настройки отображения карты">
          <label className="field">Категория<select value={category} onChange={e => setCategory(e.target.value)}><option value="">Все категории</option>{[...new Set(baseProjection.nodes.map(categoryOf))].map(id => <option key={id} value={id}>{categoryLabels[id]}</option>)}</select></label>
          <label className="field">Критичность<select value={riskFilter} onChange={e => setRiskFilter(e.target.value)}><option value="">Все состояния</option>{[...new Map([...graphVisuals(baseProjection.nodes,snapshot.reports,'risks',snapshot).values()].map(v => [v.risk,v])).values()].map(v => <option key={v.risk} value={v.risk}>{v.label}</option>)}</select></label>
          <label className="field">Библиотеки<select value={libraries} onChange={(e) => { setLibraries(e.target.value); setGroup(null) }}><option value="grouped">Сгруппированы</option><option value="all">Все</option><option value="hidden">Скрыты</option></select></label>
          <label className="map-filter"><input type="checkbox" checked={service} onChange={(e) => setService(e.target.checked)} />Служебные</label>
          <button className="button" onClick={() => { setLibraries('all'); setService(true); setGroup(null) }}>Показать всё</button>
        </div>
        <div className="map-modes" role="group" aria-label="Режим окраски карты"><button className="button" aria-pressed={colorMode === 'types'} onClick={() => setColorMode('types')}>По категориям</button><button className="button" aria-pressed={colorMode === 'risks'} onClick={() => setColorMode('risks')}>По критичности</button></div>
        <form onSubmit={search} role="search" className="map-search"><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Название, путь, пакет…" aria-label="Поиск по карте" /><button className="button" aria-label="Найти компонент">↵</button></form>
      </div>
      <div className="graph-summary"><p>Узлов: {projection.nodes.length}, связей: {projection.edges.length} <span className="muted graph-update-age">Обновлено {analysisAge}</span></p>
      </div>
      {notice && <p className="graph-counts" role="status">{notice}</p>}
      {selectedId && !selected && <p role="status" className="graph-counts">Компонент отсутствует в текущем снимке. <a href="#/map">Вернуться к карте</a></p>}
      <GraphCanvas revision={snapshot.commits??snapshot.meta?.commitSha} projection={projection} visuals={visuals} colorMode={colorMode} selectedId={group?.id ?? selected?.id} search={query} focusId={focusId} onSelect={(node) => { if (node.synthetic) setGroup(node); else { setGroup(null); window.location.hash = `/map/${node.id}` } }} onClear={() => { setGroup(null); window.location.hash = '/map' }} />
      <footer className="map-footer">
      <div className="compact-map-legend" aria-label="Легенда цветов карты">{colorMode === 'risks' ? Object.entries(riskColors).map(([id,color]) => <span key={id}><i style={{background:color}} />{riskLabels[id] ?? (id==='checked'?'Проверено доступным набором':'Нет данных')}</span>) : [...new Set(projection.nodes.map(categoryOf))].map(id=><span key={id}><i style={{background:categoryColors[id]}} />{categoryLabels[id]}: {projection.nodes.filter(n=>categoryOf(n)===id).length}</span>)}</div>
      <div className="map-legend"><span>→ зависимость</span><span>┄ декларация / предполагаемая связь</span><span className="muted">Нажмите на компонент для деталей</span></div></footer>
    </section>
    <aside className={`map-settings${inspectorOpen?'':' is-collapsed'}`} aria-label="Настройки и детали карты"><div className="inspector-heading"><h2>Компонент</h2><button className="button" aria-label={inspectorOpen?'Свернуть инспектор':'Открыть инспектор'} aria-expanded={inspectorOpen} onClick={()=>setInspectorOpen(!inspectorOpen)}>{inspectorOpen?'›':'‹'}</button></div>
    {inspectorOpen && (group || selected ? <NodePanel node={group ?? selected} graph={graph} confirmed={confirmed} onConfirm={onConfirm} onExpand={() => { setLibraries('all'); setGroup(null) }} /> : <p className="inspector-placeholder">Выберите компонент</p>)}
    </aside>
  </div>
}
