import { useState } from 'react'
import { api } from '../api.js'

// Backend endpoint POST /api/projects/:id/disconnect is not implemented in this project yet.
// Set to true once the backend supports it.
const DISCONNECT_SUPPORTED = false

export function ConnectedRepositories({ project, onConnected, onRemoved, disabled = false }) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const [removing,setRemoving] = useState(null)
  async function disconnect(id) {
    setBusy(true);setError('')
    try {const result=await api(`projects/${encodeURIComponent(project.id)}/disconnect`,{repositoryId:id});setRemoving(null);onRemoved(result)}
    catch(error){setError(error.message)}finally{setBusy(false)}
  }
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await api(`projects/${encodeURIComponent(project.id)}/repositories`, { url })
      setUrl('')
      setAdding(false)
      onConnected(result.project)
    } catch (error) { setError(error.message) } finally { setBusy(false) }
  }
  return <section className="card account-card repository-connect">
    <div className="split-heading"><h2>GitHub <span className="muted small">Подключено: {project.repositories?.length ?? 0}</span></h2>
      {project.repositories?.length > 0 && <button className="button" type="button" disabled={busy || disabled} onClick={() => { setAdding(!adding); setError('') }}>{adding ? 'Отмена' : 'Дополнить'}</button>}
    </div>
    {(!project.repositories?.length || adding) && <form onSubmit={submit} className="repository-connect-form">
      <label className="field">Ссылка на репозиторий
        <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://github.com/owner/repo" required disabled={busy || disabled} />
      </label>
      <button className="button primary" disabled={busy || disabled}>{busy ? 'Подключаем…' : 'Подключить и анализировать'}</button>
      <p className="small muted">Публичный репозиторий. Анализ запустится автоматически.</p>
    </form>}
    {project.repositories?.length > 0 && <ul className="line-list" aria-label="Подключённые репозитории">
      {(project.repositories ?? []).map((repo) => <li key={repo.id} className="connected-repository-row">
        <a className="text-link" href={repo.url} target="_blank" rel="noreferrer">{repo.fullName} ↗</a>
        <span className="repository-meta"><span className="repository-branch">{repo.defaultBranch}</span>{repo.language && <span className="repository-language">{repo.language}</span>}</span>
        {DISCONNECT_SUPPORTED && onRemoved && <span className="repository-actions">{removing===repo.id ? <><span className="small">История сохранится. Отключить? </span><button className="button" disabled={busy||disabled} onClick={()=>disconnect(repo.id)}>Да</button> <button className="button" disabled={busy} onClick={()=>setRemoving(null)}>Отмена</button></> : <button className="button" disabled={busy||disabled} onClick={()=>setRemoving(repo.id)}>Отключить</button>}</span>}
      </li>)}
    </ul>}
    {error && <p className="account-error" role="alert">{error}</p>}
    <details className="quiet-details"><summary>О данных и AI</summary><p>Анализируются публичные исходники. При включённом ИИ очищенная выборка кода передаётся в NVIDIA API Catalog (build.nvidia.com). Ключ GitHub пользователя не требуется.</p></details>
  </section>
}
