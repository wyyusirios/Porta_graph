import { StrictMode, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { Layout } from './components/Layout.jsx'
import { Overview } from './pages/Overview.jsx'
import { SystemMap, MapFilters } from './pages/SystemMap.jsx'
import { Analysis, Repositories } from './pages/ProjectPages.jsx'
import { Impact } from './pages/Impact.jsx'
import { CodeWorkspace } from './pages/Code.jsx'
import { Assistant, Documentation } from './pages/Tools.jsx'
import { AuthPage, LoadingPage, ProjectsPage, useLoad } from './pages/Account.jsx'
import { ConnectedWorkspace } from './pages/ConnectedWorkspace.jsx'
import { api } from './api.js'
import { WorkspaceData, useWorkspaceData } from './workspaceData.js'
import { Security, Changes } from './pages/WorkspaceSections.jsx'
import { unifiedReports } from './reporting.js'
import { FullReport } from './pages/ReportLibrary.jsx'
import { explanationContext } from './assistantContext.js'
import './styles.css'

const pageTitles = {
  overview: 'обзор',
  repositories: 'репозитории',
  analysis: 'анализ',
  map: 'Архитектурный граф',
  changes: 'Изменения',
  findings:'Проблемы и рекомендации',
  security: 'Безопасность',
  impact: 'отчёты',
  assistant: 'ИИ-ассистент',
  docs: 'документация',
  source: 'исходный код',
  code: 'граф кода',
}

import { formatAge } from './formatAge.js'

function subscribeToHash(update) {
  window.addEventListener('hashchange', update)
  return () => window.removeEventListener('hashchange', update)
}

function readHash() {
  return window.location.hash.replace(/^#\/?/, '')
}

function App() {
  const session = useLoad('session')
  const [sessionUser, setSessionUser] = useState()
  const user = sessionUser === undefined ? session.data?.user : sessionUser
  const projectId = new URLSearchParams(window.location.search).get('project')

  useEffect(() => {
    const expire = () => setSessionUser(null)
    const restore = (event) => {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener('session-expired', expire)
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('session-expired', expire)
      window.removeEventListener('pageshow', restore)
    }
  }, [])

  if (!session.data) return <LoadingPage error={session.error} retry={session.retry} />
  if (!user) return <AuthPage onSignIn={setSessionUser} />
  if (projectId) return <ProjectPage key={projectId} projectId={projectId} user={user} />
  return <ProjectsPage user={user} onSignOut={() => setSessionUser(null)} />
}

function ProjectPage({ projectId, user }) {
  const endpoint = `projects/${encodeURIComponent(projectId)}`
  const { data: loadedData, error, retry } = useLoad(endpoint)
  const [analysisResult, setAnalysisResult] = useState(null)
  const data = analysisResult ?? loadedData
  const reports = useMemo(()=>unifiedReports(data?.snapshot?.reports),[data?.snapshot?.reports])
  const hash = useSyncExternalStore(subscribeToHash, readHash)

  useEffect(() => {
    if (!['queued', 'running'].includes(data?.project?.analysisJob?.status)) return
    const controller = new AbortController()
    let timer
    const poll = async () => {
      try {
        const status = await api(`${endpoint}/analysis`, undefined, controller.signal)
        if (status.project) { if (!controller.signal.aborted) setAnalysisResult(status) }
        else if (['queued','running'].includes(status.analysisJob?.status)) {
          if (!controller.signal.aborted) setAnalysisResult(previous => { const current = previous ?? loadedData; return { ...current, project: { ...current.project, analysisJob: status.analysisJob } } })
        } else {
          const fresh = await api(endpoint, undefined, controller.signal)
          if (!controller.signal.aborted) setAnalysisResult(fresh)
        }
      } catch (error) { if (error.name !== 'AbortError') timer = setTimeout(poll, 3000); return }
      if (!controller.signal.aborted) timer = setTimeout(poll, 1500)
    }
    timer = setTimeout(poll, 500)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [endpoint, data?.project?.analysisJob?.id, data?.project?.analysisJob?.status])

  if (!data) {
    return <LoadingPage error={error} retry={error?.status === 404 ? undefined : retry}>
      <a className="text-link" href="?">← мои проекты</a>
    </LoadingPage>
  }
  if (!data.snapshot) return <ConnectedWorkspace initialProject={data.project} user={user} hash={hash} onAnalyzed={setAnalysisResult} />

  const snapshot = { ...data.snapshot, reports, stats:data.snapshot.stats?.map(s=>s.metric==='reports'?{...s,value:reports.length,segments:[[reports.length,'уникальных замечаний',s.accent]]}:s), reportDocuments:data.project.reportDocuments, latestRunId:data.project.runs[0]?.id, nodesById: new Map(data.snapshot.nodes.map((node) => [node.id, node])) }
  return (
    <WorkspaceData.Provider value={snapshot}>
      <Workspace key={`${data.project.id}:${data.project.runs[0]?.id}`} project={data.project} user={user} endpoint={endpoint} onAnalyzed={setAnalysisResult}
        onProjectUpdated={(project) => setAnalysisResult({ ...data, project })} />
    </WorkspaceData.Provider>
  )
}

function Workspace({ project, user, endpoint, onAnalyzed, onProjectUpdated }) {
  const snapshot = useWorkspaceData()
  const { selectedNode, replayable } = snapshot
  const hash = useSyncExternalStore(subscribeToHash, readHash)
  const [page, item, fileId, detailId] = (hash || 'overview').split('/')
  const title = Object.hasOwn(pageTitles, page) ? pageTitles[page] : 'страница-не-найдена'
  const [confirmed, setConfirmed] = useState(() => new Set(project.confirmed))
  const [showWeak, setShowWeak] = useState(true)
  const [showShared, setShowShared] = useState(true)
  const [runs, setRuns] = useState(project.runs)
  const [pending, setPending] = useState(false)
  const [aiPending, setAiPending] = useState(false)
  const [analysisMode,setAnalysisMode] = useState('STANDARD')
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now)
  const analysis = runs[0] ?? { id: 0, time: null }
  const analysisAge = formatAge(analysis.time, now)

  useEffect(() => {
    const ticker = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(ticker)
  }, [])

  useEffect(() => {
    document.title = `${title.replaceAll('-', ' ')}, ${project.name}, PortaGraph`
    window.scrollTo(0, 0)
  }, [title, project.name])

  async function runAnalysis() {
    setPending(true)
    setError('')
    try {
      const result = await api(`${endpoint}/analysis`, { background: true, mode: analysisMode })
      const runs = result.runs ?? result.project.runs
      setRuns(runs)
      setNow(Date.now())
      onAnalyzed(result)
      if (result.project?.analysisJob) window.location.hash = '/analysis'
    } catch (error) {
      setError(error.message)
    } finally {
      setPending(false)
    }
  }

  async function confirmNode(nodeId) {
    setError('')
    try {
      const result = await api(`${endpoint}/confirmations`, { nodeId })
      setConfirmed((previous) => new Set([...previous, ...result.confirmed]))
    } catch (error) {
      setError(error.message)
    }
  }
  async function retryAI(runId) {
    setAiPending(true); setError('')
    try { const result = await api(`${endpoint}/ai`, {runId:typeof runId==='number'?runId:undefined}); setRuns(result.project.runs); onAnalyzed(result) }
    catch (error) { setError(error.message) }
    finally { setAiPending(false) }
  }

  let actions
  const checking = pending || ['queued', 'running'].includes(project.analysisJob?.status)
  if (page === 'overview' || page === 'analysis') {
    actions = <>
      <label className="field compact-mode">Режим<select value={analysisMode} onChange={e => setAnalysisMode(e.target.value)} disabled={checking}><option value="STANDARD">Стандартный + ИИ</option><option value="QUICK">Быстрый без ИИ</option></select></label>
      {(replayable || project.repositories.length > 0) && <button className="button" type="button" onClick={runAnalysis} disabled={checking}>{checking ? 'анализ выполняется…' : 'обновить анализ'}</button>}
      {!replayable && page === 'overview' && <a className="button" href={`#/analysis/${analysis.id}`}>открыть анализ →</a>}
      {page === 'overview' && <a className="button primary" href="#/map">карта системы →</a>}
      {checking && <button className="button" onClick={async () => { try { onAnalyzed(await api(`${endpoint}/cancel`,{})) } catch(error) { setError(error.message) } }}>Отменить</button>}
    </>
  }
  if (page === 'map') {
    actions = <MapFilters showWeak={showWeak} showShared={showShared} onToggleWeak={setShowWeak} onToggleShared={setShowShared} />
  }

  let content
  switch (page) {
    case 'overview': content = <Overview projectName={project.name} analysisAge={analysisAge} />; break
    case 'map': content = <SystemMap selectedId={item} showWeak={showWeak} showShared={showShared} analysis={analysis} analysisAge={analysisAge}
      confirmed={confirmed} onConfirm={confirmNode} />; break
    case 'repositories': content = <Repositories project={project} onRemoved={onAnalyzed} onConnected={(updatedProject) => { onProjectUpdated(updatedProject); if (updatedProject.analysisJob) window.location.hash = '/analysis'; else runAnalysis() }} pending={checking} />; break
    case 'analysis': content = <Analysis runs={runs} pending={checking} job={project.analysisJob} item={item} />; break
    case 'findings': content = <Impact findingsOnly item={item==='document'?detailId:item==='run'?detailId:item} documentId={item==='document'?fileId:null} runId={item==='run'?fileId:null} runs={runs}/>; break
    case 'impact': content = item==='document'?<FullReport id={fileId}/>:<Impact findingsOnly={item==='findings'} item={item==='run'?detailId:item==='findings'?null:item} runId={item==='run'?fileId:null} runs={runs} />; break
    case 'assistant': content = <Assistant endpoint={endpoint} conversations={project.conversations} context={item ? snapshot.nodesById.get(item)?.name ?? snapshot.reports.find(r => r.id === item)?.title : null} explanation={item?explanationContext(snapshot,item,detailId):null} autoExplain={fileId==='explain'} contextId={item} />; break
    case 'security': content = <Security runs={runs} job={project.analysisJob} onAudit={async()=>{try{onAnalyzed(await api(`${endpoint}/analysis`,{background:true,mode:"SECURITY"}))}catch(error){setError(error.message)}}} />; break
    case 'changes': content = <Changes item={item} />; break
    case 'docs': content = <Documentation item={item} />; break
    case 'source':
    case 'code': content = <CodeWorkspace mode={page} repo={item} fileId={fileId} focusLine={detailId} />; break
    default: content = <div className="page"><h1>Страница не найдена</h1><a className="text-link" href="#/overview">к обзору →</a></div>
  }

  return (
    <WorkspaceData.Provider value={{ ...snapshot, retryAI, aiPending }}><Layout page={page==='impact'&&item&&!['document','run'].includes(item)?'findings':page} title={page==='findings'||page==='impact'&&item&&!['document','run'].includes(item)?'Проблемы и рекомендации':title} actions={actions} projectName={project.name} username={user.username}>
      <span className="sr-only" role="status">{pending ? 'Анализ выполняется' : analysis.time ? `Анализ #${analysis.id} завершён` : ''}</span>
      {error && <p className="workspace-error account-error" role="alert">{error}</p>}
      {project.lastAttempt?.status === 'failed' && <p className="workspace-error account-error" role="alert">Последняя попытка: {project.lastAttempt.message}. Показан предыдущий успешный результат.</p>}
      {content}
    </Layout></WorkspaceData.Provider>
  )
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)
