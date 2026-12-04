import { useState } from 'react'
import { ReportSeverity, reportSeverities } from '../components/ReportSeverity.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { useWorkspaceData } from '../workspaceData.js'
import { componentName } from '../graph/normalizeGraph.js'
import { AiAnalysis } from '../components/AiAnalysis.jsx'
import { ReportLibrary } from './ReportLibrary.jsx'
import { reportRepository, findingTypes, findingStatuses, isSecurityFinding, deterministicSummary, unifiedReports } from '../reporting.js'

function ReportText({ text }) {
  return text.split(/\*\*([^*\n]+)\*\*/g).map((part, index) => (
    index % 2 === 0 ? part : <strong key={index}>{part}</strong>
  ))
}

function ImpactReport({ report, standalone, base = '#/impact', sourceDocument }) {
  const snapshot = useWorkspaceData()
  const document=sourceDocument??snapshot.reportDocuments?.find(d=>(d.findings??[]).some(r=>r.id===report.id&&(!report.commit||r.commit===report.commit)))
  const sections = [
    ['Что обнаружено', report.description],
    ['Последствия', report.impact],
    ['Решение', report.recommendation],
    ['Вывод', report.conclusion],
  ]
  const documentSections = [['Где выявлено', report.location], ...sections].filter(([, text]) => text)
  if (!standalone) return <article className={`card report-row severity-${report.severity ?? 'advice'}`}><div><h2><a href={`${base}/${report.id}`}>{report.title} →</a></h2><div className="metadata-fields small muted"><span>{findingTypes[report.findingType] ?? report.category ?? 'Замечание'}</span><span>{reportRepository(report,snapshot)}</span><span>{findingStatuses[report.status] ?? 'Требует проверки'}</span></div></div><ReportSeverity severity={report.severity} /></article>

  return (
    <article className={`card summary-card report-summary impact-report severity-${report.severity ?? 'high'}${standalone ? ' impact-document' : ''}`}>
      <header className="impact-report-header">
        <div className="inline-actions">
          <ReportSeverity severity={report.severity} />
          {report.category && <span className="muted small">{report.category}</span>}
        </div>
        {standalone ? <h2>{report.title}</h2> : <h2><a href={`${base}/${report.id}`}>{report.title} →</a></h2>}
        {!standalone && report.location && <p className="impact-location"><span className="label">Где выявлено</span> {report.location}</p>}
        {report.origin && <p>{report.origin === 'ai' ? 'AI-гипотеза, требуется проверка' : `Источник: ${{ static: 'статический анализ', python_syntax: 'Python AST', semgrep: 'Semgrep', gitleaks: 'Gitleaks', osv: 'OSV-Scanner', test: 'тесты', build: 'сборка', lint: 'lint проекта', typecheck: 'проверка типов', tsc: 'TypeScript' }[report.origin] ?? report.origin}`}</p>}
        {report.riskAssessment && <section className="panel-section"><span className="label">Приоритет оценён ИИ, исходный: {reportSeverities[report.riskAssessment.originalSeverity]}</span><p>{report.riskAssessment.reason}</p></section>}
        <p className="small muted">{reportRepository(report,snapshot)}, {findingTypes[report.findingType] ?? 'Замечание'}, {findingStatuses[report.status] ?? 'Требует проверки'}, область: {({repository:'дерево репозитория',line:'строка кода',file:'файл',configuration:'конфигурация',component:'компонент'})[report.scope] ?? 'доступные данные'}</p>
        {report.cwe && <p>{report.cwe}</p>}
        {report.aiExplanation && <section className="panel-section"><h2>Пояснение ИИ</h2>{Object.entries(report.aiExplanation).map(([key,text]) => <p key={key}>{text}</p>)}</section>}
      </header>
      {standalone ? documentSections.map(([title, text]) => (
        <section className="impact-document-section" key={title}>
          <h2>{title}</h2>
          <p><ReportText text={text} /></p>
        </section>
      )) : report.location ? (
        <dl className="impact-findings">
          {sections.filter(([, text]) => text).map(([title, text]) => (
            <div key={title}>
              <dt className="label">{title}</dt>
              <dd><ReportText text={text} /></dd>
            </div>
          ))}
        </dl>
      ) : report.description && <p><ReportText text={report.description} /></p>}
      <footer className="impact-report-footer">
        {document&&<a className="text-link" href={`#/impact/document/${document.id}`}>Полный отчёт →</a>}
        {!!report.limitations?.length && <details className="quiet-details"><summary>Ограничения и статус проверки</summary><ul>{report.limitations.map((text,i) => <li key={i}>{text}</li>)}</ul><p>Источник: {report.sources?.join(', ') ?? report.origin}. Подтверждение эксплуатации не следует из совпадения с правилом.</p></details>}
        {report.evidence?.map((e) => <p key={e.id} className="source-evidence">{e.file}{e.line ? `:${e.line}` : ''} › {e.code}{/^https:\/\/github\.com\//.test(e.url ?? '') && <a className="text-link" href={e.url} target="_blank" rel="noreferrer"> источник ↗</a>}</p>)}
        {standalone ? <h2>Затронутые компоненты</h2> : <div className="label">Затронутые компоненты</div>}
        <ul className="impact-components">
          {report.affected.map((id) => <li key={id}><a href={`#/map/${id}`}>{componentName(snapshot.nodesById.get(id), snapshot)}</a></li>)}
        </ul>
        {report.documentId && <a className="text-link" href={`#/docs/${report.documentId}`}>Связанная документация →</a>}
        <a className="text-link" href={`#/assistant/${encodeURIComponent(report.id)}/explain${document?`/${document.runId}`:''}`}>Объяснить с ИИ →</a>
      </footer>
    </article>
  )
}

export function Impact({ item, runId, runs = [], securityOnly = false, findingsOnly=false, documentId }) {
  const snapshot = useWorkspaceData()
  const { edges, impactIntro, nodes, nodesById, reports: latestReports, meta, aiSummary } = useWorkspaceData()
  const run = runs.find(r => String(r.id) === runId)
  const savedDocument = documentId ? snapshot.reportDocuments?.find(d=>d.id===documentId) : null
  const reports = documentId ? unifiedReports(savedDocument?.findings) : runId ? unifiedReports(run?.reports) : latestReports
  const base = documentId ? `#/findings/document/${encodeURIComponent(documentId)}` : runId ? `#/impact/run/${runId}` : '#/findings'
  const [severity, setSeverity] = useState('')
  const [repository, setRepository] = useState(''), [findingType, setFindingType] = useState('')
  const node = nodesById.get(item)
  const selectedReport = node ? undefined : reports.find((report) => report.id === item || report.aliases?.includes(item))
  const scopedReports = securityOnly ? reports.filter(isSecurityFinding) : reports
  const activeReports = node
    ? scopedReports.filter((report) => report.node === item || report.affected?.includes(item))
    : scopedReports
  const filteredReports = activeReports.filter(report => (!securityOnly || isSecurityFinding(report)) && (!severity || (report.severity ?? 'high') === severity) && (!repository || reportRepository(report,snapshot) === repository) && (!findingType || report.findingType === findingType))
  const dependents = node ? edges.filter((edge) => edge.to === node.id) : []
  if(!item&&!runId&&!securityOnly&&!findingsOnly)return <ReportLibrary runs={runs}/>

  if (selectedReport) {
    return (
      <div className="page impact-document-page">
        <a className="text-link" href={base}>← Проблемы и рекомендации</a>
        <ImpactReport report={selectedReport} standalone base={base} sourceDocument={savedDocument} />
      </div>
    )
  }

  if (item && !node) {
    return <div className="page"><h1>Отчёт не найден</h1><a className="text-link" href="#/impact">← Отчёты</a></div>
  }

  return (
    <div className="page">
      <div className="page-heading">
        <>{node && <h2>{componentName(node)}</h2>}</>
        {runId && <p>Замечания анализа #{runId}{!run?.reports ? ', для старого запуска подробности не сохранены' : ''}</p>}
        {node && <a className="text-link" href="#/impact">← Отчёты</a>}
      </div>
      {!securityOnly && !node && !findingsOnly && <><AiAnalysis ai={runId ? run?.ai ?? (run === runs[0] ? meta?.ai : null) : meta?.ai} summary={runId ? run?.aiSummary ?? (run === runs[0] ? aiSummary : null) : aiSummary} analysisHref={runId ? `#/analysis/${runId}` : '#/analysis'} />
      <details className="card summary-card"><summary>Общий отчёт и репозитории</summary><p>{runId ? run?.summary ?? 'Итог этого исторического запуска не сохранён.' : deterministicSummary(snapshot)}</p><p>Компоненты: {runId ? run?.counts?.nodes ?? '—' : nodes.length}, связи: {runId ? run?.counts?.edges ?? '—' : edges.length}, уникальные находки: {reports.length}</p><p>{Object.entries(reportSeverities).map(([key,label]) => `${label}: ${reports.filter(r => r.severity === key).length}`).join(', ')}</p>{[...new Set(reports.map(r => reportRepository(r,snapshot)).concat(runId ? run?.commits?.map(c => c.repository) ?? [] : snapshot.repositories.map(r => r.displayName ?? r.id)))].map(name => <details className="panel-section" key={name}><summary>{name}, {reports.filter(r => reportRepository(r,snapshot) === name).length} находок</summary><p>{runId ? 'Сведения сохранённого запуска.' : snapshot.repositories.find(r => (r.displayName ?? r.id) === name)?.description}</p><ul>{reports.filter(r => reportRepository(r,snapshot) === name).map(r => <li key={r.id}><a href={`${base}/${r.id}`}>{r.title}</a></li>)}</ul><p>Порядок исправлений: сначала критические и высокие риски, затем средние замечания. Подтвердите применимость по доказательствам.</p></details>)}</details></>}
      <div className="severity-summary" aria-label="Сводка по критичности">{Object.entries(reportSeverities).map(([id,label])=><span key={id}>{label}: <b>{activeReports.filter(r=>(r.severity??'advice')===id).length}</b></span>)}</div>
      <div className="page-tools impact-tools">
        <SelectField label="Репозиторий" value={repository} onChange={e => setRepository(e.target.value)}><option value="">Все репозитории</option>{[...new Set(activeReports.map(r => reportRepository(r,snapshot)))].map(name => <option key={name}>{name}</option>)}</SelectField>
        <SelectField label="Тип проблемы" value={findingType} onChange={e => setFindingType(e.target.value)}><option value="">Все типы</option>{[...new Set(activeReports.map(r => r.findingType).filter(Boolean))].map(id => <option key={id} value={id}>{findingTypes[id] ?? id}</option>)}</SelectField>
        {(
          <SelectField label="Приоритет" value={severity} onChange={(event) => setSeverity(event.target.value)}>
            <option value="">Все приоритеты</option>
            {Object.entries(reportSeverities).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </SelectField>
        )}
      </div>
      <p className="small muted" role="status">Показано отчётов {filteredReports.length} из {activeReports.length}</p>
      {filteredReports.map((report) => <ImpactReport key={report.id} report={report} base={base} />)}
      {!filteredReports.length && <p>{securityOnly ? snapshot.securityCoverage?.some(r=>r.checks.some(c=>c.status==='CHECKED')) ? 'В рамках выполненных проверок уязвимостей не обнаружено' : 'Нет завершённых проверок безопасности.' : 'Для выбранных фильтров отчётов нет.'}</p>}
      {node && (
        <section className="card summary-card">
          <h2>прямые зависимости от {componentName(node)}</h2>
          {dependents.length ? <ul className="line-list">
            {dependents.map(({ id, from }) => <li key={id}><a href={`#/map/${from}`}>{from} →</a></li>)}
          </ul> : <p>Входящих связей нет.</p>}
          <a className="text-link" href={`#/map/${node.id}`}>открыть на карте →</a>
        </section>
      )}
    </div>
  )
}
