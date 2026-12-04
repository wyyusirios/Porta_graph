import { activeProject } from '../navigation.js'
import { useEffect, useId, useRef, useState } from 'react'
import brandMark from '../../assets/brand-mark.svg'
import { sectionFor, subsections } from './workspaceNavigation.js'
import { NavIcon } from './NavIcon.jsx'

const navigation = [
  ['Проект', [['overview', 'Обзор'], ['repositories', 'Репозитории'], ['map', 'Архитектурный граф'], ['findings', 'Проблемы и рекомендации'], ['security', 'Безопасность'], ['changes', 'Изменения'], ['assistant', 'ИИ-ассистент']]],
]
const sectionDescriptions = {
  overview: 'Сводка проекта и результаты анализа',
  repositories: 'Подключённые GitHub-репозитории',
  analysis: 'История запусков и результаты проверок',
  map: 'Компоненты проекта и их зависимости',
  source: 'Исходные файлы из последнего анализа',
  code: 'Связи между изученными файлами',
  security: 'Результаты проверок безопасности',
  changes: 'Потенциальные последствия изменений',
  assistant: 'Поиск по изученному коду и компонентам',
  impact: 'Сохранённые документы анализа',
  findings:'Уникальные находки и рекомендации',
  docs: 'Документы и сведения о компонентах',
}

function Brand({ onNavigate }) {
  return (
    <a className="brand" href="?" onClick={onNavigate}>
      <img src={brandMark} width="24" height="24" alt="" />
      <span translate="no">PortaGraph</span>
    </a>
  )
}

function Navigation({ page, projectName, username, onNavigate, expandedSections, onExpand }) {
  const prefix = useId()
  return (
    <div className="sidebar-content">
      <a className="project-link" href="#/overview" onClick={onNavigate}>
        <strong>{projectName}</strong>
        <span>роль: владелец</span>
      </a>
      <nav aria-label="Навигация по проекту">
        {navigation.map(([group, items]) => (
          <div className="nav-group" key={group}>
            <h2 className="label">{group}</h2>
            <ul>
              {items.map(([id, label]) => {
                const children = subsections[id], expanded = expandedSections.has(id), active = id === sectionFor(page)
                const buttonId = `${prefix}-${id}-toggle`, listId = `${prefix}-${id}-pages`
                return <li key={id}>
                  {children ? <>
                    <button className="nav-link nav-parent" type="button" id={buttonId} data-section={id} data-active={active}
                      aria-expanded={expanded} aria-controls={listId} onClick={() => onExpand(id,!expanded)}
                      onKeyDown={event => {
                        if (event.key === 'ArrowRight') { event.preventDefault(); if (!expanded) onExpand(id,true); else document.getElementById(listId)?.querySelector('a')?.focus() }
                        if (event.key === 'ArrowLeft' && expanded) { event.preventDefault(); onExpand(id,false) }
                      }}>
                      <NavIcon name={id} /><span>{label}</span>
                      <svg className="nav-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d={expanded ? 'm4 6 4 4 4-4' : 'm6 4 4 4-4 4'} /></svg>
                    </button>
                    <ul className="nav-subsections" id={listId} aria-labelledby={buttonId} hidden={!expanded}
                      onKeyDown={event => { if (event.key === 'ArrowLeft') { event.preventDefault(); onExpand(id,false); document.getElementById(buttonId)?.focus() } }}>
                      {children.map(([child, text]) => <li key={child}><a className="nav-sub-link" href={`#/${child}`} aria-current={page === child ? 'page' : undefined} onClick={onNavigate}>{text}</a></li>)}
                    </ul>
                  </> : <a className="nav-link" data-section={id} data-active={active} href={`#/${id}`} aria-current={active ? 'page' : undefined} onClick={onNavigate}><NavIcon name={id} />{label}</a>}
                </li>
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="sidebar-footer">
        <span>{username}</span>
        <a className="text-link" href="?">← мои проекты</a>
      </div>
    </div>
  )
}

export function Layout({ page, title, actions, projectName, username, children }) {
  const drawer = useRef(null)
  const main = useRef(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const defaultSection = subsections[sectionFor(page)] ? sectionFor(page) : null
  const storageKey=`portagraph:nav:${username}:${activeProject()??'local'}`
  const [expandedSections,setExpandedSections]=useState(()=>{let stored=[];try{const value=JSON.parse(window.localStorage.getItem(storageKey));if(Array.isArray(value))stored=value.filter(id=>subsections[id])}catch{}return new Set([...stored,...(defaultSection?[defaultSection]:[])])})
  function setExpandedSection(id,open){setExpandedSections(current=>{const next=new Set(current);if(open)next.add(id);else next.delete(id);return next})}
  useEffect(()=>{if(defaultSection)setExpandedSections(current=>current.has(defaultSection)?current:new Set([...current,defaultSection]))},[page,defaultSection])
  useEffect(()=>{try{window.localStorage.setItem(storageKey,JSON.stringify([...expandedSections]))}catch{}},[expandedSections,storageKey])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 781px)')
    const dialog = drawer.current
    function closeOnDesktop(event) {
      if (event.matches) dialog.close()
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  function closeMenu() {
    drawer.current.close()
  }

  function choosePage(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    closeMenu()
    main.current.focus({ preventScroll: true })
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main" onClick={(event) => {
        event.preventDefault()
        main.current.focus()
      }}>перейти к содержанию</a>
      <aside className="sidebar">
        <Brand />
        <Navigation page={page} projectName={projectName} username={username} expandedSections={expandedSections} onExpand={setExpandedSection} />
      </aside>
      <header className="mobile-header">
        <Brand />
        <button className="button menu-toggle" type="button" aria-haspopup="dialog" aria-controls="mobile-menu" aria-expanded={menuOpen} onClick={() => {
          drawer.current.showModal()
          setMenuOpen(true)
        }}>
          <span aria-hidden="true">☰</span> меню
        </button>
      </header>
      <dialog ref={drawer} className="menu-drawer" id="mobile-menu" aria-label="Меню проекта"
        onClose={() => setMenuOpen(drawer.current.open)}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeMenu()
        }}>
        <div className="menu-drawer-body">
          <div className="sidebar-top">
            <Brand onNavigate={choosePage} />
            <button className="button menu-close" type="button" aria-label="Закрыть меню" onClick={closeMenu} autoFocus>×</button>
          </div>
          <Navigation page={page} projectName={projectName} username={username} onNavigate={choosePage} expandedSections={expandedSections} onExpand={setExpandedSection} />
        </div>
      </dialog>
      <main ref={main} id="main" className="workspace" data-page={page} tabIndex={-1}>
        <header className="topbar">
          <div className="section-heading-inline"><h1 className="section-name">{(title ?? page).replaceAll('-', ' ')}</h1>
            {sectionDescriptions[page] && <span className="section-description">{sectionDescriptions[page]}</span>}
          </div>
          {actions && <div className="topbar-actions">{actions}</div>}
        </header>
        {children}
      </main>
    </div>
  )
}
