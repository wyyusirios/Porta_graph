const key = 'portagraph:active-project'
export function activeProject() {
  const explicit = new URLSearchParams(location.search).get('project')
  if(explicit) return explicit
  if(location.pathname==='/projects') return null
  if(history.state?.projectId) return history.state.projectId
  try { return sessionStorage.getItem(key) } catch { return null }
}
export function readRoute() {
  return location.hash.startsWith('#/') ? location.hash.slice(2) : location.pathname.replace(/^\//,'').replace(/^app\.html$/,'')
}
function cleanAddress() {
  const projectId = activeProject()
  const route = readRoute() || (projectId ? 'overview' : 'projects')
  try { if(projectId) sessionStorage.setItem(key,projectId) } catch {}
  history.replaceState({...history.state,projectId},'', '/' + route)
}
export function subscribeNavigation(update) {
  const change=()=>{ cleanAddress(); update() }
  window.addEventListener('hashchange',change)
  window.addEventListener('popstate',change)
  return ()=>{window.removeEventListener('hashchange',change);window.removeEventListener('popstate',change)}
}
export function initializeNavigation() {
  cleanAddress()
  document.addEventListener('click',event=>{
    const link=event.target.closest('a')
    if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||!link||link.target||link.hasAttribute('download'))return
    const href=link.getAttribute('href')
    if(href==='?') {event.preventDefault();history.pushState({projectId:null},'','/projects');window.dispatchEvent(new PopStateEvent('popstate'));return}
    if(href?.startsWith('#/')) {event.preventDefault();history.pushState({projectId:activeProject()},'',href.slice(1));window.dispatchEvent(new PopStateEvent('popstate'))}
  })
}
