import { useEffect,useState } from 'react'
import { useWorkspaceData } from '../workspaceData.js'
import { SelectField } from '../components/SelectField.jsx'
import { componentName } from '../graph/normalizeGraph.js'

function fileHref(page, file) {
  return `#/${page}/${file.repo}/${file.id}`
}
function CodeText({text}) {
  return text.split(/(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:const|let|var|function|return|import|from|export|class|if|else|for|while|def|async|await|try|catch|throw|new|true|false|null|None|True|False)\b)/g).map((part,i)=>{
    const type=/^(\/\/|#)/.test(part)?'comment':/^["']/.test(part)?'string':/^(const|let|var|function|return|import|from|export|class|if|else|for|while|def|async|await|try|catch|throw|new|true|false|null|None|True|False)$/.test(part)?'keyword':null
    return type?<span className={`code-token-${type}`} key={i}>{part}</span>:part
  })
}

export function CodeWorkspace({ mode, repo, fileId,focusLine }) {
  const { sourceFiles, selectedCodeComponent, repositories: projectRepositories, nodesById } = useWorkspaceData()
  const activeRepo = repo ?? selectedCodeComponent ?? sourceFiles[0]?.repo ?? ''
  const files = sourceFiles.filter((file) => file.repo === activeRepo)
  const selected = fileId ? files.find((file) => file.id === fileId) : files[0]
  const repositories = [...new Set(sourceFiles.map((file) => file.repo))]

  return (
    <div className="page">
<div className="page-tools">
        <SelectField label={projectRepositories[0]?.entryNode ? 'компонент' : 'репозиторий'} value={activeRepo} onChange={(event) => { window.location.hash = `/${mode}/${event.target.value}` }}>
          {!repositories.includes(activeRepo) && <option value={activeRepo}>{activeRepo}</option>}
          {repositories.map((id) => <option key={id} value={id}>{componentName(nodesById.get(id))}</option>)}
        </SelectField>
        <SelectField label="файл" value={selected?.id ?? ''} disabled={!files.length} onChange={(event) => { window.location.hash = `/${mode}/${activeRepo}/${event.target.value}` }}>
          {!selected && <option value="">выберите файл</option>}
          {files.map((file) => <option key={file.id} value={file.id}>{file.name}</option>)}
        </SelectField>
        <a className="button" href={`#/map/${activeRepo}`}>вернуться на карту →</a>
      </div>
      {selected ? (
        mode === 'source' ? <SourceFile key={selected.id} file={selected} focusLine={focusLine} /> : <FileGraph file={selected} />
      ) : <p>{files.length ? 'Фрагмент не найден. Выберите его из списка.' : 'Для этого компонента нет фрагментов.'}</p>}
    </div>
  )
}

function SourceFile({ file,focusLine }) {
  const { sourceFiles } = useWorkspaceData()
  const [copyStatus, setCopyStatus] = useState('')
  const dependency = sourceFiles.find((item) => item.id === file.dependsOn)
  const lines=file.code.split('\n')
  useEffect(()=>{if(focusLine)document.getElementById(`source-line-${Number(focusLine)}`)?.scrollIntoView?.({block:'center'})},[file.id,focusLine])

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(file.code)
      setCopyStatus('Фрагмент скопирован.')
    } catch {
      setCopyStatus('Копирование недоступно. Можно выделить фрагмент вручную.')
    }
  }

  return (
    <section className="card summary-card">
      <div className="split-heading">
        <h2>{file.name}{file.line && `:${file.line}`}</h2>
        <button className="button" type="button" onClick={copyCode}>скопировать</button>
      </div>
      <pre tabIndex={0} aria-label="Фрагмент кода"><code>{lines.map((text,index)=><span id={`source-line-${(file.line??1)+index}`} className={`source-code-line${Number(focusLine)===(file.line??1)+index?' is-focused':''}`} data-line={(file.line??1)+index} key={index}><CodeText text={text}/>{index<lines.length-1?'\n':''}</span>)}</code></pre>
      {copyStatus && <p role="status">{copyStatus}</p>}
      <div className="inline-actions">
        <a className="text-link" href={fileHref('code', file)}>открыть граф кода →</a>
        {file.documentId && <a className="text-link" href={`#/docs/${file.documentId}`}>по документации →</a>}
        {dependency && <a className="text-link" href={`#/map/${dependency.repo}`}>связь с {dependency.repo} →</a>}
      </div>
    </section>
  )
}

function FileGraph({ file }) {
  const { sourceFiles } = useWorkspaceData()
  const dependencies = sourceFiles.filter((item) => (file.dependencies ?? [file.dependsOn]).includes(item.id))
  const dependents = sourceFiles.filter((item) => (item.dependencies ?? [item.dependsOn]).includes(file.id))
  return (
    <section className="card summary-card">
      <h2>связи файла</h2>
      <div className="file-graph">
        <FileLinks title="используют" files={dependents} />
        <div className="file-link current-file">
          <span className="label">выбранный файл</span>
          <strong>{file.name}</strong>
          <span className="muted small">{file.repo}</span>
          <a className="text-link" href={fileHref('source', file)}>открыть код →</a>
        </div>
        <FileLinks title="зависит от" files={dependencies} />
      </div>
    </section>
  )
}

function FileLinks({ title, files }) {
  return (
    <div className="file-links">
      <h3 className="label">{title}</h3>
      {files.length ? files.map((file) => (
        <a className="file-link" key={file.id} href={fileHref('code', file)}>
          <strong>{file.name} →</strong>
          <span className="muted small">{file.repo}</span>
        </a>
      )) : <span className="muted small">нет связей</span>}
    </div>
  )
}
