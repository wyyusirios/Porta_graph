const menu = document.querySelector('.main-nav')
const trigger = document.querySelector('.menu-toggle')
function setOpen(open) {
  menu.classList.toggle('is-open', open)
  trigger.setAttribute('aria-expanded', String(open))
  trigger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню')
}
trigger.addEventListener('click', () => setOpen(trigger.getAttribute('aria-expanded') !== 'true'))
menu.addEventListener('click', (event) => { if (event.target.closest('a')) setOpen(false) })
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && trigger.getAttribute('aria-expanded') === 'true') {
    setOpen(false)
    trigger.focus()
  }
})

const demo = document.querySelector('.demo-workspace')
const meanings = {
  frontend: ['Frontend', 'Пользовательский интерфейс обращается к API.', 'Проверено доступным набором, замечаний нет.'],
  api: ['API', 'Связывает интерфейс и хранилище.', 'Потенциальная критическая проблема, требуется проверка.'],
  auth: ['Авторизация', 'Отвечает за доступ к операциям.', 'Данных проверки недостаточно.'],
  database: ['База данных', 'Хранилище данных системы.', 'Замечание средней критичности.']
}
document.querySelectorAll('[data-demo-mode]').forEach(button => button.addEventListener('click', () => {
  demo.dataset.mode = button.dataset.demoMode
  document.querySelectorAll('[data-demo-legend]').forEach(legend=>{legend.hidden=legend.dataset.demoLegend!==button.dataset.demoMode})
  document.querySelectorAll('[data-demo-mode]').forEach(other => other.setAttribute('aria-pressed',String(other === button)))
}))
document.querySelectorAll('[data-demo-node]').forEach(button => button.addEventListener('click', () => {
  const selected = button.dataset.demoNode
  demo.querySelectorAll('[data-demo-source]').forEach(edge => {
    const connected = edge.dataset.demoSource === selected || edge.dataset.demoTarget === selected
    edge.classList.toggle('is-highlighted', connected)
    edge.setAttribute('marker-end', connected ? 'url(#demo-arrow-selected)' : 'url(#demo-arrow)')
  })
  const [title,purpose,status] = meanings[selected]
  demo.querySelector('h3').textContent = title
  demo.querySelector('[data-demo-placeholder]').hidden = true
  demo.querySelector('[data-demo-details]').hidden = false
  demo.querySelector('[data-demo-purpose]').textContent = purpose
  demo.querySelector('[data-demo-status]').textContent = status
  document.querySelectorAll('[data-demo-node]').forEach(other => other.setAttribute('aria-pressed',String(other === button)))
}))
