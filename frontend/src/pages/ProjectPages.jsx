import { useState } from 'react'
import { types } from '../data.js'
import { includesText, useWorkspaceData } from '../workspaceData.js'
import { RepositoryTable } from '../components/RepositoryTable.jsx'
import { SearchField } from '../components/SearchField.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { ConnectedRepositories } from '../components/ConnectedRepositories.jsx'
import { VerificationProgress } from '../components/VerificationProgress.jsx'
import { FileCoverage } from '../components/FileCoverage.jsx'
import { unifiedReports,analysisAILabel } from '../reporting.js'

export function Repositories({ project, onConnected, onRemoved, pending }) {
  const { repositories } = useWorkspaceData()
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('')
  const roles = [...new Set(repositories.map((repo) => repo.type))]
  const matches = repositories.filter((repo) =>
    (!role || role === repo.type) && includesText(`${repo.id} ${repo.description}`, query)
  )

  return (
    <div className="page">
      <ConnectedRepositories project={project} onConnected={onConnected} onRemoved={onRemoved} disabled={pending} />
      {pending && <p role="status">Проверяем обновлённый список репозиториев…</p>}
      <h2>Результаты анализа</h2>
      <div className="page-tools">
        <SearchField label="Поиск репозиториев" placeholder="найти репозиторий" value={query} onChange={setQuery} />
        <SelectField label="роль" value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="">все роли</option>
          {roles.map((id) => <option key={id} value={id}>{types[id].label}</option>)}
        </SelectField>
        {(query || role) && <button className="button" type="button" onClick={() => {
          setQuery('')
          setRole('')
        }}>сбросить фильтры</button>}
      </div>
      <p className="muted small" role="status">найдено: {matches.length} из {repositories.length}</p>
      {matches.length ? <section className="card"><RepositoryTable rows={matches} /></section> : <p>Репозитории не найдены.</p>}
    </div>
  )
}

export function Analysis({ runs, pending, item, job }) {
  const [allRuns, setAllRuns] = useState(false)
  const snapshot = useWorkspaceData()
  const { edges, name, nodes, repositories, summary } = snapshot
  const selected = runs.find((run) => String(run.id) === item)
  const latest = selected === runs[0]
  const counts = selected?.counts ?? (latest ? { repositories: repositories.length, nodes: nodes.length, edges: edges.length } : null)
  const activeRun = selected ?? (!item ? runs[0] : null)
  const currentResult = !item || latest
  const ai = activeRun?.ai ?? (currentResult ? snapshot.meta?.ai : null)
  const aiSummary = activeRun?.aiSummary ?? (currentResult ? snapshot.aiSummary : null)

  return (
    <div className="page">
      <section className="analysis-overview" aria-label="Сводка анализа"><h2>{pending && !item ? 'Последний завершённый анализ' : 'Результаты анализа'}</h2><div className="analysis-metrics"><span>Репозитории <b>{activeRun?.counts?.repositories ?? (currentResult?repositories.length:'—')}</b></span><span>Файлы <b>{activeRun?.coverage?.filesRead ?? (currentResult ? snapshot.meta?.coverage?.filesRead : '—')}</b></span><span>Проверки <b>{activeRun?.verification?.repositories.flatMap(r => r.steps ?? []).filter(s => s.tool !== 'source' && ['passed','issues','failed'].includes(s.status)).length ?? '—'}</b></span><span>Проблемы <b>{(activeRun?.reports ? unifiedReports(activeRun.reports).length : undefined) ?? (currentResult ? snapshot.reports.length : '—')}</b></span></div><a className="text-link" href={item ? `#/impact/run/${item}` : '#/findings'}>Перейти к проблемам →</a></section>
      {job && ['queued', 'running', 'failed', 'interrupted','cancelled'].includes(job.status) && <VerificationProgress job={job} />}
      {(pending && !item || ai || aiSummary) && <p className="small muted" aria-label="Состояние AI-разбора">ИИ: {pending && !item ? job?.stage==='ai' ? 'формируется разбор текущего запуска' : 'ожидает завершения проверок текущего запуска' : ai?.status==='completed' ? 'разбор сохранён в отчётах' : analysisAILabel(activeRun,ai).toLocaleLowerCase('ru-RU')}. <a className="text-link" href={activeRun?.id ? `#/impact/document/analysis-${activeRun.id}` : '#/impact'}>{pending && !item?'Последний отчёт →':'Полный отчёт →'}</a></p>}
      {activeRun?.verification && !['queued', 'running'].includes(job?.status) && <VerificationProgress verification={activeRun.verification} compactSummary reportContext={snapshot} reports={activeRun?.reports ? unifiedReports(activeRun.reports) : currentResult?snapshot.reports:[]} />}
      {!pending && <FileCoverage snapshot={currentResult ? snapshot : { meta: { coverage: selected?.coverage ?? {} } }} />}
      {item && <section className="card summary-card">
        <div className="split-heading">
          <h2>{selected ? `анализ #${selected.id}` : 'запуск не найден'}</h2>
          <a className="text-link" href="#/analysis">все запуски →</a>
        </div>
        {selected && <>
          <p>✓ завершён, {name}</p>
          {counts ? <p>Репозитории, {counts.repositories} / компоненты, {counts.nodes} / связи, {counts.edges}</p> : <p>Подробная сводка этого старого запуска не сохранена.</p>}
          {selected.reports && <a className="text-link" href={`#/impact/run/${selected.id}`}>Замечания этого запуска: {selected.reports.length} →</a>}
          {latest ? <a className="text-link" href="#/map">открыть актуальную карту →</a> : <p className="muted small">Карта хранится только для последнего успешного запуска.</p>}
        </>}
      </section>}
      <section className="card summary-card" aria-label="Запуски анализа">
        <h2>запуски анализа</h2>
        {pending && <p role="status">Следующий запуск выполняется…</p>}
        <div className="table-scroll"><table><thead><tr><th>Запуск</th><th>Дата</th><th>Состояние</th><th>ИИ</th><th>Проблемы</th></tr></thead><tbody>{(allRuns ? runs : runs.slice(0,5)).map(run => <tr key={run.id}><th><a href={`#/analysis/${run.id}`}>анализ #{run.id}</a></th><td>{run.time ? new Date(run.time).toLocaleString('ru-RU') : 'готовый снимок'}</td><td>{run.status === 'completed_with_warnings' ? 'Завершён с ограничениями' : 'Завершён'}</td><td>{analysisAILabel(run,run===runs[0]?snapshot.meta?.ai:null)}</td><td>{(run.reports?unifiedReports(run.reports).length:undefined) ?? run.counts?.reports ?? '—'}</td></tr>)}</tbody></table></div>
        {runs.length > 5 && <button className="button" onClick={() => setAllRuns(!allRuns)}>{allRuns ? 'Последние 5' : `Вся история, ${runs.length}`}</button>}
      </section>
    </div>
  )
}
