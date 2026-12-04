import { useMemo } from 'react'
import { useWorkspaceData } from '../workspaceData.js'
import { Impact } from './Impact.jsx'
import { componentName, normalizeGraph } from '../graph/normalizeGraph.js'
import { potentialImpact } from '../graph/impactGraph.js'
import { GraphCanvas } from '../graph/GraphCanvas.jsx'
import { graphVisuals } from '../graph/graphColors.js'

export function Security({ runs,job,onAudit }) {
  const snapshot = useWorkspaceData()
  const steps = snapshot.verification?.repositories.flatMap(r => r.steps.filter(s => ['semgrep','gitleaks','osv'].includes(s.tool)).map(s => ({ ...s, repository: r.repository }))) ?? []
  return <div><div className="page security-coverage"><div className="split-heading"><button className="button primary" onClick={onAudit} disabled={['queued','running'].includes(job?.status)}>{['queued','running'].includes(job?.status)?'Аудит выполняется…':'Запустить аудит'}</button><a className="text-link" href="#/impact">Отчёты безопасности →</a></div><p role="status">{['queued','running'].includes(job?.status)?'Аудит выполняется…':job?.status==='failed'?'Произошла ошибка. Сохранены предыдущие результаты.':!snapshot.verification?'Аудит безопасности ещё не проводился':snapshot.securityCoverage?.some(r=>r.checks.some(c=>['FAILED','SKIPPED','NOT_STARTED'].includes(c.status)))?'Аудит завершён частично':'Аудит завершён'}</p><details className="quiet-details"><summary>Покрытие безопасности: проверок выполнено {steps.filter(s => ['passed','issues'].includes(s.status)).length}</summary><ul>{steps.map((s,i) => <li key={i}>{s.repository}, {s.label}: {s.status}{s.message ? `, ${s.message}` : ''}</li>)}</ul>{snapshot.securityCoverage?.map(repo => <details key={repo.repository}><summary>{repo.repository}</summary><ul>{repo.checks.map(check => <li key={check.category}>{check.category}: {({CHECKED:'Выполнена доступная проверка',NOT_STARTED:'Не запускалась',IN_PROGRESS:'Выполняется',NOT_APPLICABLE:'Не применима',SKIPPED:'Пропущена',FAILED:'Ошибка'})[check.status]}, {check.reason}</li>)}</ul></details>)}<p>Полноценный межрепозиторный и независимый глубокий аудит — в разработке. Отсутствие находок не гарантирует безопасность.</p></details></div><Impact runs={runs} securityOnly /></div>
}
export function Changes({ item }) {
  const snapshot=useWorkspaceData(), graph=useMemo(()=>normalizeGraph(snapshot),[snapshot.nodes,snapshot.edges,snapshot.sourceFiles])
  const selected=graph.nodes.find(n=>n.id===item), affected=useMemo(()=>potentialImpact(graph,selected?.id),[graph,selected?.id])
  const visuals=useMemo(()=>graphVisuals(affected.nodes,snapshot.reports,'types',snapshot),[affected,snapshot.reports])
  const related=selected?snapshot.reports.filter(r=>(r.findingType==='change_impact'||r.category==='change_impact'||r.change?.componentId===selected.id)&&[r.node,...(r.affected??[])].includes(selected.id)):[]
  return <section className="page changes-page" aria-label="Моделирование последствий">
    <label className="field change-component">Изменяемый компонент<select value={selected?.id??''} onChange={e=>{window.location.hash=e.target.value?`/changes/${e.target.value}`:'/changes'}}><option value="">Выберите компонент</option>{graph.nodes.map(n=><option key={n.id} value={n.id}>{componentName(n,snapshot)}</option>)}</select></label>
    {!selected ? <p className="changes-empty">Выберите компонент, чтобы оценить потенциальные последствия его изменения.</p> : <>
      <p className="impact-counts" role="status">Прямых зависимых: <b>{affected.direct}</b>, Транзитивно затронутых: <b>{affected.transitive}</b></p>
      <p className="small muted">Модель по сохранённым связям, не результат Git diff. Стрелка A → B означает зависимость A от B; потенциальное влияние распространяется в обратном направлении.</p>
      <GraphCanvas storageScope={`changes:${selected.id}`} revision={snapshot.commits??snapshot.meta?.commitSha} projection={affected} selectedId={selected.id} visuals={visuals} onSelect={n=>{window.location.hash=`/changes/${n.id}`}} onClear={()=>{}} />
      <div className="split-heading"><h2>Затронутые компоненты</h2><a className="text-link" href={`#/map/${selected.id}`}>Открыть на карте →</a></div>
      {affected.depths.size>1?<ul className="line-list">{affected.nodes.filter(n=>n.id!==selected.id).sort((a,b)=>affected.depths.get(a.id)-affected.depths.get(b.id)||a.id.localeCompare(b.id)).map(n=><li key={n.id}><a href={`#/map/${n.id}`}>{componentName(n,snapshot)}</a><span>{affected.depths.get(n.id)===1?'Прямая зависимость':`Транзитивно, ${affected.depths.get(n.id)} шага`}</span></li>)}</ul>:<p>Наблюдаемых зависимых компонентов нет.</p>}
      {related.length>0&&<section aria-label="Связанные отчёты о последствиях"><h2>Отчёты о последствиях</h2><ul className="line-list">{related.map(r=><li key={r.id}><a href={`#/impact/${r.id}`}>{r.title}</a></li>)}</ul></section>}
    </>}
    <p className="small muted development-note">Сравнение коммитов и анализ фактически изменённого кода — в разработке.</p>
  </section>
}
