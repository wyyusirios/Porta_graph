import { useState } from 'react'
import { useWorkspaceData } from '../workspaceData.js'
import { RepositoryTable } from '../components/RepositoryTable.jsx'
import { ReportSeverity } from '../components/ReportSeverity.jsx'
import { AnalysisMetadata } from '../components/AnalysisMetadata.jsx'
import { componentName } from '../graph/normalizeGraph.js'

function StatCard({ stat, analysisAge }) {
  return (
    <section className="card stat-card" style={{ '--accent': `var(--${stat.accent})` }}>
      <h2 className="label"><a className="overview-section-link" href={stat.metric === 'reports' ? '#/findings' : /репозитор/i.test(stat.label) ? '#/repositories' : /файл|анализ/i.test(stat.label) ? '#/analysis' : /компонент|связ/i.test(stat.label) ? '#/map' : '#/findings'}>{stat.label}</a></h2>
      <div className="stat-value">
        <strong style={{ color: stat.valueColor && `var(--${stat.valueColor})` }}>{stat.value}</strong>
        <span>{stat.unit}{stat.valueColor && typeof stat.value === 'number' && ` (анализ ${analysisAge})`}</span>
      </div>
      <div className="stat-strip" aria-hidden="true">
        {stat.segments.map(([count, label, color]) => <span key={label} style={{ flexGrow: count, backgroundColor: `var(--${color})` }} />)}
      </div>
      <ul className="stat-key">
        {stat.segments.map(([count, label, color]) => (
          <li key={label}><span aria-hidden="true" style={{ backgroundColor: `var(--${color})` }} /><b>{count}</b> {label}</li>
        ))}
      </ul>
    </section>
  )
}

export function Overview({ projectName, analysisAge }) {
  const [expanded, setExpanded] = useState(false)
  const snapshot = useWorkspaceData()
  const { centralComponents, description, reports, repositories, stats, nodesById } = snapshot
  const documents = [...(snapshot.reportDocuments ?? [])].sort((a,b) => new Date(b.time ?? 0) - new Date(a.time ?? 0)).slice(0,3)

  return (
    <div className="page overview">
      <div className="page-heading">
        <h2 className="project-title">{projectName}</h2>
        <p>{description}</p>
      </div>
      <div className="overview-summary">
      <AnalysisMetadata snapshot={snapshot} />
      <div className="stats-grid">
        {stats.map((stat) => <StatCard key={stat.label} stat={stat} analysisAge={analysisAge} />)}
      </div>
      </div>
      <section className="card overview-repositories">
        <div className="card-heading">
          <h2><a className="overview-section-link" href="#/repositories">Репозитории</a></h2><span className="muted small">[{repositories.length}]</span>
        </div>
        <RepositoryTable expanded={expanded} />
        {repositories.length > 3 && <button className="expand-table" type="button" aria-controls="repository-rows" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'свернуть ↑' : `раскрыть все ${repositories.length} ↓`}
        </button>}
      </section>
      <div className="overview-details">
        <section className="card summary-card">
          <h2><a className="overview-section-link" href="#/map">Центральные компоненты</a></h2>
          <div className="label">входящих связей</div>
          <ul className="line-list">
            {centralComponents.map(([id, count]) => <li key={id}><a href={`#/map/${id}`}>{componentName(nodesById.get(id), snapshot)}</a><span>{count}</span></li>)}
          </ul>
        </section>
        <section className="card summary-card overview-reports">
          <h2><a className="overview-section-link" href="#/impact">Отчёты</a></h2>
          <ul className="line-list overview-report-list">{documents.map(document => (
            <li key={document.id}><a href={`#/impact/document/${document.id}`}>Отчёт № {document.runId}<span className="small muted">{document.type === 'security' ? 'Аудит безопасности' : 'Анализ проекта'}</span>{document.time && <time className="small muted" dateTime={new Date(document.time).toISOString()}>{new Date(document.time).toLocaleString('ru-RU')}</time>}</a></li>
          ))}</ul>
          {!documents.length && <p className="small muted">Сохранённых отчётов пока нет.</p>}
        </section>
        <section className="card summary-card report-summary">
          <div className="card-heading"><h2><a className="overview-section-link" href="#/findings">Проблемы и рекомендации</a></h2></div>
          <ul className="line-list report-list">
            {reports.slice(0, 3).map((report) => (
              <li key={report.id}><ReportSeverity severity={report.severity} /><a href={`#/findings/${report.id}`}>{report.title}</a></li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
