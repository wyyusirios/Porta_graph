import { useEffect, useState } from 'react'
import brandMark from '../../assets/brand-mark.svg'
import { api } from '../api.js'

export function useLoad(path) {
  const [result, setResult] = useState({})
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api(path, undefined, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ data })
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ error })
      })
    return () => controller.abort()
  }, [path, attempt])

  function retry() {
    setResult({})
    setAttempt((current) => current + 1)
  }

  return { ...result, retry }
}

export function AccountPage({ children, wide = false }) {
  useEffect(() => { document.title = 'PortaGraph' }, [])

  return (
    <main className={wide ? 'account-page account-wide' : 'account-page'}>
      <div className="brand" translate="no"><img src={brandMark} width="24" height="24" alt="" />PortaGraph</div>
      {children}
    </main>
  )
}

export function LoadingPage({ error, retry, children }) {
  return (
    <AccountPage>
      <p role={error ? 'alert' : 'status'}>{error?.message ?? 'Загрузка…'}</p>
      {error && retry && <button className="button" type="button" onClick={retry}>Повторить</button>}
      {children}
    </AccountPage>
  )
}

export function AuthPage({ onSignIn }) {
  const [registering, setRegistering] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const { user } = await api(registering ? 'register' : 'login', Object.fromEntries(fields))
      onSignIn(user)
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccountPage>
      <form className="card account-card" onSubmit={submit}>
        <h1>{registering ? 'Регистрация' : 'Вход'}</h1>
        <label className="field">Логин
          <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
            pattern={registering ? '[a-z]{1,16}' : undefined} maxLength={registering ? 16 : 32}
            aria-describedby={registering ? 'username-hint' : undefined} required />
        </label>
        {registering && <p className="small muted" id="username-hint">От 1 до 16 строчных английских букв.</p>}
        <label className="field">Пароль
          <input key={String(registering)} name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'}
            pattern={registering ? '[A-Za-z0-9]{16,32}' : undefined} maxLength={registering ? 32 : 128}
            aria-describedby={registering ? 'password-hint' : undefined} required />
        </label>
        {registering && <p className="small muted" id="password-hint">От 16 до 32 английских букв или цифр.</p>}
        {error && <p className="account-error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>{registering ? 'Зарегистрироваться' : 'Войти'}</button>
      </form>
      <button className="button" type="button" disabled={busy} onClick={() => {
        setRegistering(!registering)
        setError('')
      }}>{registering ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт'}</button>
    </AccountPage>
  )
}

function projectHref(id) {
  return `?project=${encodeURIComponent(id)}#/overview`
}

function ProjectCard({ project, onChanged }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(project.name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function change(action, data = {}) {
    setBusy(true); setError('')
    try { await api(`projects/${project.id}/${action}`, data); onChanged() }
    catch (error) { setError(error.message); setBusy(false) }
  }
  return <li className="card project-management">
    {editing ? <form className="project-create" onSubmit={(event) => { event.preventDefault(); change('rename', { name }) }}>
      <label className="field">Новое название<input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required autoFocus disabled={busy} /></label>
      <button className="button primary" disabled={busy}>Сохранить</button><button className="button" type="button" disabled={busy} onClick={() => { setEditing(false); setName(project.name) }}>Отмена</button>
    </form> : <>
      <a className="project-open" href={projectHref(project.id)}><strong>{project.name}</strong><span>Открыть →</span></a>
      <p className="small muted">{project.hasAnalysis ? (project.analysisKind === 'source' ? 'Анализ исходников готов' : 'Демо-анализ готов') : `Репозиториев: ${project.repositories.length}`}</p>
      <div className="inline-actions"><button className="button" disabled={busy} onClick={() => setEditing(true)}>Переименовать</button>
        <button className="button" disabled={busy} onClick={() => { if (window.confirm(`Удалить проект «${project.name}» из списка?`)) change('delete') }}>Удалить</button></div>
    </>}
    {error && <p className="account-error" role="alert">{error}</p>}
  </li>
}

export function ProjectsPage({ user, onSignOut }) {
  const { data, error: loadError, retry } = useLoad('projects')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function createProject(event) {
    event.preventDefault()
    const name = new FormData(event.currentTarget).get('name').trim()
    if (!name) {
      setError('Введите название проекта.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const { project } = await api('projects', { name })
      window.location.assign(projectHref(project.id))
    } catch (error) {
      setError(error.message)
      setBusy(false)
    }
  }

  async function signOut() {
    setBusy(true)
    setError('')
    try {
      await api('logout', {})
      onSignOut()
    } catch (error) {
      setError(error.message)
      setBusy(false)
    }
  }

  return (
    <AccountPage wide>
      <header className="split-heading">
        <h1>Мои проекты</h1>
        <div className="inline-actions">
          <span className="muted account-name">{user.username}</span>
          <button className="button" type="button" onClick={signOut} disabled={busy}>Выйти</button>
        </div>
      </header>
      <form className="card account-card" onSubmit={createProject}>
        <h2>Новый проект</h2>
        <div className="project-create">
          <label className="field">Название проекта<input name="name" maxLength={80} required /></label>
          <button className="button primary" disabled={busy}>Создать проект</button>
        </div>
      </form>
      {error && <p className="account-error" role="alert">{error}</p>}
      {loadError ? (
        <div className="inline-actions">
          <p role="alert">{loadError.message}</p>
          <button className="button" type="button" onClick={retry}>Повторить</button>
        </div>
      ) : !data ? <p role="status">Загрузка проектов…</p> : data.projects.length ? (
        <ul className="project-list">
          {data.projects.map((project) => (
            <ProjectCard key={`${project.id}:${project.name}`} project={project} onChanged={retry} />
          ))}
        </ul>
      ) : <p>У вас пока нет проектов.</p>}
    </AccountPage>
  )
}
