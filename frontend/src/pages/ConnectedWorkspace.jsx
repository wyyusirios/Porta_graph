import { useEffect, useState } from 'react'
import { Layout } from '../components/Layout.jsx'
import { ConnectedRepositories } from '../components/ConnectedRepositories.jsx'
import { api } from '../api.js'
import { VerificationProgress } from '../components/VerificationProgress.jsx'
import { WorkspaceData } from '../workspaceData.js'
import { ReportLibrary,FullReport } from './ReportLibrary.jsx'

const titles = { overview: 'обзор', repositories: 'репозитории', analysis: 'анализ', map: 'Архитектурный граф', findings:'Проблемы и рекомендации', changes:'Изменения', security:'Безопасность', source:'Исходный код', code:'Связи файлов', impact: 'отчёты', assistant: 'ассистент', docs: 'документация' }
const emptyMessages = {
  findings:'Актуальные замечания появятся после анализа текущего списка репозиториев. Сохранённые результаты доступны в отчётах.',
  analysis: 'Запусков анализа пока нет. Нажмите «Построить схему и проверить код».',
  map: 'Нажмите «Построить схему и проверить код». Сайт загрузит исходники GitHub и построит карту каталогов и импортов.',
  impact: 'Отчётов пока нет: для них необходим анализ кода.',
  assistant: 'После анализа здесь будет доступен поиск по изученным файлам и компонентам.',
  docs: 'После анализа здесь появятся изученные исходные файлы с привязкой к commit GitHub.',
  changes:'Для моделирования последствий сначала нужна карта компонентов. Подключите репозиторий и дождитесь анализа.',
  security:'Результатов проверок безопасности пока нет. Они появятся после анализа подключённого репозитория.',
  source:'Исходники появятся после загрузки и анализа репозитория.',
  code:'Связи файлов появятся после анализа поддерживаемых исходников.',
}

export function ConnectedWorkspace({ initialProject, user, hash, onAnalyzed }) {
  const [project, setProject] = useState(initialProject)
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const page = (hash || 'overview').split('/')[0]
  const repositories = project.repositories ?? []
  const title = titles[page] ?? 'страница не найдена'
  const checking = pending || ['queued', 'running'].includes(project.analysisJob?.status)
  function removed(result){onAnalyzed(result);setNotice('Подключение отключено. История сохранена. Запустите анализ оставшихся репозиториев для обновления карты.')}
  async function retryAI(runId){setPending(true);setError('');try{onAnalyzed(await api(`projects/${encodeURIComponent(project.id)}/ai`,{runId}))}catch(error){setError(error.message)}finally{setPending(false)}}
  const historyContext={name:project.name,reportDocuments:project.reportDocuments??[],nodesById:new Map(),repositories:[],latestRunId:null,retryAI,aiPending:pending}
  useEffect(() => { setProject(initialProject) }, [initialProject])

  useEffect(() => {
    document.title = `${title}, ${project.name}, PortaGraph`
    window.scrollTo(0, 0)
  }, [title, project.name])

  async function analyze(selectedProject = project) {
    setPending(true)
    setError('')
    try {
      const result = await api(`projects/${encodeURIComponent(selectedProject.id)}/analysis`, { background: true })
      onAnalyzed(result)
      window.location.hash = result.project?.analysisJob ? '/analysis' : '/overview'
    } catch (error) { setError(error.message) } finally { setPending(false) }
  }

  function connected(updatedProject) {
    setProject(updatedProject)
    if (updatedProject.analysisJob) { onAnalyzed({ project: updatedProject, snapshot: null }); window.location.hash = '/analysis'; return }
    setNotice('Репозиторий подключён. Загружаем файлы и строим схему.')
    window.location.hash = '/overview'
    analyze(updatedProject)
  }

  return <Layout page={page} title={title} projectName={project.name} username={user.username}
    actions={['overview','repositories','analysis'].includes(page) ? <><button className="button primary" onClick={() => analyze()} disabled={checking || !repositories.length}>{checking ? 'Проверки выполняются…' : 'Запустить анализ'}</button><a className="button" href="#/repositories">подключить репозиторий</a></> : null}>
    {page==='impact' && error && <p role="alert" className="account-error">{error}</p>}
    {page==='impact' ? <WorkspaceData.Provider value={historyContext}>{hash.split('/')[1]==='document'?<FullReport id={hash.split('/')[2]}/>:<ReportLibrary runs={project.runs}/>}</WorkspaceData.Provider> : <div className="page">
      {notice && <p role="status">{notice}</p>}
      {pending && <p role="status">Загружаем файлы GitHub, проверяем синтаксис и импорты. Это может занять несколько минут.</p>}
      {error && <p role="alert" className="account-error">{error}</p>}
      {project.analysisJob && page==='analysis' && <VerificationProgress job={project.analysisJob} />}
      {page === 'overview' && <h2 className="project-title">{project.name}</h2>}
      {page==='analysis' && project.runs?.length>0 && <section className="card"><h2>Сохранённые запуски</h2><ul className="line-list">{project.runs.map(run=><li key={run.id}><a href={`#/impact/document/analysis-${run.id}`}>Анализ #{run.id} → отчёт</a></li>)}</ul><p>Карта текущего списка репозиториев ещё не построена.</p></section>}
      {page === 'overview' ? <>
        <p>Рабочее пространство проекта. Подключено репозиториев: {repositories.length}.</p>
        {repositories.length ? <section className="card summary-card">
          <div className="split-heading"><h2>Подключённые репозитории</h2><a className="text-link" href="#/repositories">управлять →</a></div>
          <ul className="line-list">{repositories.map((repo) => <li key={repo.id}>
            <div><a className="text-link" href={repo.url} target="_blank" rel="noreferrer">{repo.fullName} ↗</a><p className="small">{repo.description}</p></div>
            <span>{repo.defaultBranch}{repo.language ? `, ${repo.language}` : ''}</span>
          </li>)}</ul>
          <p>Репозитории сохранены. Нажмите «Построить схему и проверить код»: сайт загрузит исходники, проверит синтаксис JavaScript/TypeScript/JSON и локальные импорты.</p>
        </section> : <>
          <p>Подключите первый репозиторий GitHub. Все репозитории проекта добавляются вручную по очереди.</p>
          <ConnectedRepositories project={project} onConnected={connected} onRemoved={removed} />
        </>}
      </> : page === 'repositories' ? <ConnectedRepositories project={project} onConnected={connected} onRemoved={removed} disabled={checking} />
        : page==='analysis' && project.runs?.length>0 ? null : emptyMessages[page] ? <section className="card summary-card"><p>{emptyMessages[page]}</p><a className="text-link" href="#/repositories">к репозиториям →</a></section>
          : <a className="text-link" href="#/overview">к обзору →</a>}
    </div>}
  </Layout>
}
