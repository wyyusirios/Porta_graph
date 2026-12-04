import { assistantMemory } from '../assistantMemory.js'
import { AiText } from '../components/AiText.jsx'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { relationLabels, types } from '../data.js'
import { documentStatuses, includesText, useWorkspaceData } from '../workspaceData.js'
import { SearchField } from '../components/SearchField.jsx'
import { SelectField } from '../components/SelectField.jsx'
import { componentName } from '../graph/normalizeGraph.js'
import { api } from '../api.js'

function DocumentationSection({ heading, text }) {
  const value = String(text ?? '')
  if (heading === 'Каталоги') {
    const groups = []
    for (const line of value.split('\n').filter(line=>line.trim())) {
      const split = line.indexOf(':')
      const path = split < 0 ? line : line.slice(0,split)
      const name = split < 0 ? '' : line.slice(split+1).trim()
      if(path==='.' || !groups.length) groups.push({name:path==='.'?name:'Каталоги',rows:[]})
      if(path!=='.') groups.at(-1).rows.push({path,name})
    }
    return <section className="documentation-section"><h2>{heading}</h2><div className="directory-groups">{groups.map((group,i)=><section className="directory-group" key={i}><h3>{group.name}</h3><dl>{group.rows.map((row,j)=><div key={j}><dt>{row.path}</dt><dd>{row.name!==row.path?row.name:'—'}</dd></div>)}</dl></section>)}</div></section>
  }
  return <section className="documentation-section"><h2>{heading}</h2>{/^[{[]/.test(value.trim())?<pre tabIndex={0}>{value}</pre>:<p className="documentation-text">{value}</p>}</section>
}

export function Documentation({ item }) {
  const { documents, sourceFiles, nodesById } = useWorkspaceData()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const selected = documents.find((document) => document.id === item)
  const matches = documents.filter((document) =>
    (!status || document.status === status) && includesText(`${document.title} ${document.summary}`, query)
  )

  return (
    <div className="page documentation-page">
      <div className="page-heading documentation-heading">
        <>{selected && <h2>{selected.title}</h2>}</>
        {item && <a className="text-link" href="#/docs">← Все документы</a>}
      </div>
      {selected ? (
        <article className="card documentation-document">
          <div className="documentation-intro"><p>{selected.summary}</p><Status status={selected.status} /></div>
          {selected.sourceFileId && <pre tabIndex={0} aria-label="Исходный файл"><code>{sourceFiles.find((file) => file.id === selected.sourceFileId)?.code}</code></pre>}
          {selected.sections.map(([heading, text]) => <DocumentationSection key={heading} heading={heading} text={text} />)}
          <section className="documentation-section"><h2>Компоненты на карте</h2>
          <ul className="line-list">
            {selected.nodes.map((id) => <li key={id}><a href={`#/map/${id}`}>{componentName(nodesById.get(id))} →</a></li>)}
          </ul></section>
        </article>
      ) : item ? <p>Документ не найден.</p> : (
        <>
          <div className="page-tools documentation-tools">
            <SearchField label="Поиск документов" placeholder="найти документ" value={query} onChange={setQuery} />
            <SelectField label="статус" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">все статусы</option>
              {Object.entries(documentStatuses).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </SelectField>
          </div>
          <p className="small muted" role="status">найдено: {matches.length}</p>
          {matches.length ? matches.map((document) => (
            <section className="card documentation-card" key={document.id}>
              <div className="split-heading">
                <h2><a href={`#/docs/${document.id}`}>{document.title} →</a></h2>
                <Status status={document.status} />
              </div>
              <p>{document.summary}</p>
            </section>
          )) : <p>Документы с такими параметрами не найдены.</p>}
        </>
      )}
    </div>
  )
}

function Status({ status }) {
  return <span className={`document-status status-${status}`}>{documentStatuses[status]??status}</span>
}

function createSearchIndex({ documents, edges, nodes, sourceFiles }) {
  return [
    ...nodes.map((node) => ({
      title: componentName(node), kind: (types[node.type] ?? types.module).label, description: node.description,
      href: `#/map/${node.id}`, searchable: `${node.id} ${node.path ?? ''} ${node.stack ?? ''} ${node.issues?.join(' ') ?? ''}`,
      relations: edges.filter((edge) => edge.from === node.id),
    })),
    ...sourceFiles.map((file) => ({
      id: `snippet:${file.id}`,
      title: file.line ? `${file.name}:${file.line}` : file.name, kind: 'код', description: file.repo,
      href: `#/source/${file.repo}/${file.id}`, searchable: file.code,
    })),
    ...documents.map((document) => ({
      title: document.title, kind: 'документ', description: document.summary,
      href: `#/docs/${document.id}`, searchable: document.sections.flat().join(' '),
    })),
  ]
}

function searchWorkspace(query, searchIndex) {
  const words = query.match(/[\p{L}\p{N}_.\-/]+/gu) ?? []
  if (!words.length) return []

  return searchIndex.map((entry) => {
    const score = words.reduce((total, word) => {
      if (includesText(entry.title, word)) return total + 4
      if (includesText(entry.description, word) || includesText(entry.searchable, word)) return total + 1
      return total
    }, 0)
    return { ...entry, score }
  }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score)
}

export function Assistant({ endpoint, conversations = [], assistantJob, context, explanation,autoExplain=false,contextId }) {
  const snapshot = useWorkspaceData()
  const store=useMemo(()=>assistantMemory(endpoint,conversations,assistantJob),[endpoint])
  const state=useSyncExternalStore(store.subscribe,store.get)
  const {query,submitted,mode,error,dialogId}=state
  const messages=state.messages.filter(m=>(m.dialogId??'legacy')===dialogId)
  const pending=state.job?.status==='running'
  const pendingQuestion=pending?state.job.question:''
  const setQuery=query=>store.update({query}),setMode=mode=>store.update({mode}),setSubmitted=submitted=>store.update({submitted})
  const searchIndex = useMemo(() => createSearchIndex(snapshot), [snapshot])
  const results = searchWorkspace(submitted, searchIndex)
  const sentExplanation=useRef(null)
  const sendQuestion=useCallback((question,runId,keepDraft=false)=>store.send(question,runId,keepDraft),[store])
  useEffect(()=>{
    if(!pending)return
    let stopped=false
    const timer=setInterval(()=>api(endpoint).then(result=>{if(!stopped)store.hydrate(result.project)}).catch(()=>{}),2000)
    return()=>{stopped=true;clearInterval(timer)}
  },[store,endpoint,pending])
  useEffect(()=>{
    if(!autoExplain||!explanation||sentExplanation.current===explanation.key)return
    // A deferred action survives StrictMode's setup/cleanup probe without duplicate paid requests.
    const timer=setTimeout(()=>{
      sentExplanation.current=explanation.key;setMode('ai');setQuery(explanation.question)
      const suffix=explanation.runId?`/${explanation.runId}`:''
      window.history.replaceState(window.history.state,'',`${window.location.pathname}${window.location.search}#/assistant/${encodeURIComponent(contextId)}/context${suffix}`)
      window.dispatchEvent(new Event('hashchange'))
      void sendQuestion(explanation.question,explanation.runId,true)
    },0)
    return ()=>clearTimeout(timer)
  },[autoExplain,explanation?.key,contextId,sendQuestion])

  async function submit(event) {
    event.preventDefault()
    if(pending||!query.trim())return
    if (mode === 'ai') {
      await sendQuestion(`${context && !explanation ? `Контекст: ${context}. ` : ''}${query.trim()}`,explanation?.runId)
      return
    }
    if (query.trim()) setSubmitted(query.trim())
  }

  return (
    <div className="page">
      <div className="page-heading">
        <div className="inline-actions"><button className="button" aria-pressed={mode === 'local'} onClick={() => setMode('local')}>Локальный поиск</button><button className="button" aria-pressed={mode === 'ai'} onClick={() => setMode('ai')}>Спросить ИИ</button></div>
        {explanation ? <div className="assistant-context"><span className="label">Выбранный компонент</span><p>{explanation.components}</p>{explanation.title!==explanation.components&&<p className="small muted">Замечание: {explanation.title}</p>}</div> : context && <p>Контекст: {context}</p>}
      </div>
      <form className="card summary-card" onSubmit={submit}>
        <div className="page-tools">
          <SearchField label="Запрос ассистенту" placeholder={snapshot.examples[0] ? `например, ${snapshot.examples[0]}` : 'найти компонент или фрагмент'} value={query} onChange={setQuery} />
          <button className="button primary" type="submit" disabled={!query.trim() || pending}>{pending ? 'Ожидаем ответ…' : mode === 'ai' ? 'Отправить →' : 'найти →'}</button>
        </div>
        <div className="inline-actions">
          {mode === 'local' && snapshot.examples.map((example) => (
            <button type="button" className="button" key={example} onClick={() => {
              setQuery(example)
              setSubmitted(example)
            }}>{example}</button>
          ))}
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {pendingQuestion && <section className="card summary-card" role="status"><h2>Разбираем выбранный контекст</h2><p>{explanation?.title??pendingQuestion}</p><p className="small muted">ИИ сопоставляет компонент, результаты проверок и доказательства. Ответ появится в диалоге ниже.</p></section>}
      {mode === 'ai' && <section className="card summary-card" aria-label="Диалог с ИИ"><div className="assistant-dialog-heading"><h2>Диалог</h2><div className="inline-actions"><a className="text-link" href="#/impact">Отчёты проекта →</a><button className="button" type="button" onClick={()=>store.newDialog()}>Новый диалог</button></div></div><label className="field assistant-history">История диалогов<select value={dialogId} onChange={event=>store.update({dialogId:event.target.value,query:'',error:''})}>{[...new Set([dialogId,...state.messages.map(m=>m.dialogId??'legacy'),...(state.job?.dialogId?[state.job.dialogId]:[])])].map(id=><option key={id} value={id}>{(state.messages.find(m=>(m.dialogId??'legacy')===id)?.question??(state.job?.dialogId===id?state.job.question:'Новый диалог')).slice(0,70)}</option>)}</select></label>{messages.length ? messages.map((message,index) => <div className="panel-section" key={index}><h2>{message.question}</h2><AiText text={message.answer ?? 'Не удалось получить ответ ИИ'} /></div>) : <p>Задайте вопрос о компонентах, зависимостях или результатах проверок. Используются сохранённые данные проекта.</p>}</section>}
      {mode === 'local' && submitted && <section className="card summary-card" aria-labelledby="assistant-results">
        <h2 id="assistant-results">результаты поиска</h2>
        <p role="status">{results.length ? `«${submitted}», найдено: ${results.length}` : `По запросу «${submitted}» ничего не найдено.`}</p>
        <ul className="search-results">
          {results.map((entry) => (
            <li key={entry.id ?? entry.href}>
              <div className="split-heading"><a href={entry.href}>{entry.title} →</a><span className="label">{entry.kind}</span></div>
              <p>{entry.description}</p>
              {!!entry.relations?.length && <p className="small">
                {entry.relations.map((edge, index) => (
                  <span key={edge.id}>{index > 0 && ', '}{relationLabels[edge.type]} <a className="text-link" href={`#/map/${edge.to}`}>{edge.to}</a></span>
                ))}
              </p>}
            </li>
          ))}
        </ul>
      </section>}
    </div>
  )
}
