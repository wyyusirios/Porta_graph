import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { JSDOM } from 'jsdom'
import { reportDocument } from '../../backend/src/analysis/report-document.js'
import { analyzeSources } from '../../backend/src/services/source-analysis.js'

const bundle = await build({
  entryPoints: [new URL('../src/main.jsx', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')],
  bundle: true, write: false, format: 'iife', jsx: 'automatic',
  loader: { '.css': 'empty', '.svg': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"development"' },
})
const repo = { id: 1, fullName: 'owner/repo', url: 'https://github.com/owner/repo', defaultBranch: 'main', language: 'JavaScript' }
const project = { id: 'abc-123', name: 'Test Project', repositories: [], runs: [], confirmed: [] }

test('Analysis keeps AI status and full failure explanation lives only in Reports', async (t) => {
  const snapshot = analyzeSources('test', [{ repository: repo, commit: 'a'.repeat(40), paths: ['src/a.js'], files: [{ path: 'src/a.js', text: 'const x = 1;' }] }])
  snapshot.meta.ai = { provider: 'cloudru', status: 'unavailable', failureCode: 'timeout', reason: 'GigaChat не ответил за 90 секунд.' }
  const { window } = await open(t, { repositories: [repo], snapshot })
  await navigate(window,'analysis')
  assert.ok(window.document.querySelector('[aria-label="Состояние AI-разбора"]'))
  assert.equal(window.document.querySelector('[aria-label="AI-разбор результатов"]'),null)
  await navigate(window,'impact/document/analysis-1')
  assert.match(window.document.querySelector('[aria-label="AI-разбор результатов"]').textContent,/Не удалось получить ответ ИИ/)
})

test('AI explanation is visible in Reports, separate from scanner findings', async (t) => {
  const snapshot = analyzeSources('test', [{ repository: repo, commit: 'a'.repeat(40), paths: ['src/a.js'], files: [{ path: 'src/a.js', text: 'const x = 1;' }] }])
  snapshot.meta.ai = { provider: 'cloudru', status: 'completed', actualModel: 'GigaChat', durationMs: 15000 }
  snapshot.aiSummary = 'Результаты проверок: синтаксических ошибок не обнаружено; выполнение программы не проверялось.'
  const { window } = await open(t, { repositories: [repo], snapshot })
  window.location.hash = '/impact/document/analysis-1'
  await waitFor(() => window.document.querySelector('[aria-label="AI-разбор результатов"]'))
  assert.match(window.document.querySelector('[aria-label="AI-разбор результатов"]').textContent, /Отчёт готов/)
  assert.match(window.document.querySelector('[aria-label="AI-разбор результатов"]').textContent, /выполнение программы не проверялось/)
})

async function waitFor(check) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  assert.ok(check(), 'UI did not reach expected state')
}

async function open(t, { repositories = [], duplicate = false, snapshot = null, analysisError = false, list = false, background = false, runs: initialRuns, route = 'overview', job, assistantReply } = {}) {
  const dom = new JSDOM('<div id="root"></div>', { url: list ? 'http://localhost/app.html' : `http://localhost/app.html?project=abc-123#/${route}`, runScripts: 'outside-only', pretendToBeVisual: true })
  t.after(() => dom.window.close())
  const { window } = dom
  const errors = []
  window.addEventListener('error', (event) => errors.push(event.error))
  window.scrollTo = () => {}
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  window.DOMMatrixReadOnly = class { constructor() { this.m22 = 1; this.m11 = 1 } }
  Object.defineProperty(window.HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return this.classList.contains('react-flow__node') ? 216 : 1024 } })
  Object.defineProperty(window.HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.classList.contains('react-flow__node') ? 84 : 600 } })
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.offsetWidth } })
  Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return this.offsetHeight } })
  window.HTMLElement.prototype.getBoundingClientRect = function () { return { x: 0, y: 0, top: 0, left: 0, right: this.offsetWidth, bottom: this.offsetHeight, width: this.offsetWidth, height: this.offsetHeight } }
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  let saved = { ...project, repositories, runs: snapshot?.kind === 'source' ? [{ id: 1, time: Date.now() }] : snapshot?.runs ?? [] }
  if (initialRuns) saved.runs = initialRuns
  if (job) saved.analysisJob=job
  let deleted = false
  window.confirm = () => true
  const posts = []
  window.fetch = async (path, options = {}) => {
    let result
    if (path === '/api/session') result = { user: { username: 'testuser' } }
    else if (path === '/api/projects') result = { projects: deleted ? [] : [saved] }
    else if (path.endsWith('/rename')) { saved = { ...saved, name: JSON.parse(options.body).name }; result = { project: saved } }
    else if (path.endsWith('/delete')) { deleted = true; result = { deleted: true } }
    else if (path.endsWith('/disconnect')) { posts.push({disconnect:true});saved.reportDocuments??=saved.runs.map(r=>reportDocument(snapshot,{...r,reports:r.reports??snapshot.reports,ai:r.ai??snapshot.meta?.ai,aiSummary:r.aiSummary??snapshot.aiSummary}));saved={...saved,repositories:saved.repositories.filter(r=>r.id!==JSON.parse(options.body).repositoryId)};snapshot=null;result={project:saved,snapshot} }
    else if (options.method === 'POST' && path.endsWith('/ai')) {
      posts.push({aiOnly:true});snapshot={...snapshot,aiSummary:'Повторный разбор сохранённых проверок.',meta:{...snapshot.meta,ai:{provider:'cloudru',status:'completed',actualModel:'test/model'}}};result={project:saved,snapshot}
    } else if (options.method === 'POST' && path.endsWith('/assistant')) {
      if(assistantReply)await assistantReply;posts.push({question:JSON.parse(options.body).question});result={answer:{question:JSON.parse(options.body).question,answer:'Компонент обрабатывает запросы по сохранённому графу.',ai:{status:'completed'}}}
    } else if (options.method === 'POST' && path.endsWith('/analysis')) {
      if (analysisError) return { ok: false, status: 502, json: async () => ({ error: 'GitHub недоступен. Повторите анализ.' }) }
      snapshot = analyzeSources(saved.name, saved.repositories.map((repository) => ({ repository, commit: 'a'.repeat(40), warnings: [], paths: ['src/main.js', 'lib/util.js'], files: [
        { path: 'src/main.js', text: "import '../lib/util.js'; const invalid = ;" }, { path: 'lib/util.js', text: 'export const value = 1;' },
      ] })))
      saved = { ...saved, runs: [{ id: (saved.runs[0]?.id ?? 0) + 1, time: Date.now() }, ...saved.runs] }
      result = { project: saved, snapshot, runs: saved.runs }
    } else if (options.method === 'POST') {
      posts.push(JSON.parse(options.body))
      if (duplicate) return { ok: false, status: 409, json: async () => ({ error: 'Этот репозиторий уже подключён.' }) }
      const added = posts.at(-1).url.endsWith('/second') ? { ...repo, id: 2, fullName: 'owner/second', url: 'https://github.com/owner/second' } : repo
      saved = { ...saved, repositories: [...saved.repositories, added] }
      if (background) saved = { ...saved, analysisJob: { id: 'job-1', status: 'queued', message: 'Ожидает проверки', repositories: [] } }
      result = { project: saved, snapshot }
    } else {
      if (background && saved.analysisJob?.status === 'queued') {
        snapshot = analyzeSources(saved.name, [{ repository: repo, commit: 'a'.repeat(40), paths: ['src/main.js'], files: [{ path: 'src/main.js', text: 'const x = 1;' }] }])
        const verification = { repositories: [{ repository: repo.fullName, commit: 'a'.repeat(40), steps: [{ tool: 'test', label: 'Тесты', status: 'failed', tests: { total: 2, passed: 1, failed: 1, skipped: 0 }, cases: [{ title: 'Проверка успешного ответа', status: 'passed' }, { title: 'Проверка ошибки', status: 'failed', message: 'Expected status 200' }] }] }] }
        saved = { ...saved, analysisJob: { ...saved.analysisJob, status: 'completed' }, runs: [{ id: 1, time: Date.now(), verification, reports: snapshot.reports }] }
      }
      result = { project: saved, snapshot }
    }
    if(result.project && result.snapshot)result.project={...result.project,reportDocuments:result.project.runs.map(r=>reportDocument(result.snapshot,{...r,reports:r.reports??result.snapshot.reports,ai:r.ai??result.snapshot.meta?.ai,aiSummary:r.aiSummary??result.snapshot.aiSummary}))}
    return { ok: true, status: 200, json: async () => result }
  }
  window.eval(bundle.outputFiles[0].text)
  await waitFor(() => window.document.querySelector(list ? '.project-management' : '.sidebar'))
  return { window, document: window.document, posts, errors }
}

async function navigate(window, page) {
  window.location.hash = `/${page}`
  await waitFor(() => window.document.querySelector('.workspace')?.dataset.page === page.split('/')[0])
  await new Promise(resolve=>setTimeout(resolve,20))
}

test('explain with AI opens assistant, supplies component and finding and submits exactly once in StrictMode',async(t)=>{
 const snapshot=analyzeSources('test',[{repository:repo,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'element.innerHTML = value;'}]}])
 const report=snapshot.reports.find(r=>r.title==='Запись HTML напрямую')
 const {window,document,posts}=await open(t,{repositories:[repo],snapshot,route:`findings/${report.id}`})
 const link=[...document.querySelectorAll('a')].find(a=>a.textContent==='Объяснить с ИИ →');assert.ok(link);link.click()
 await waitFor(()=>posts.some(p=>p.question))
 await waitFor(()=>document.querySelector('[aria-label="Диалог с ИИ"]')?.textContent.includes('Компонент обрабатывает запросы'))
 assert.equal(posts.filter(p=>p.question).length,1)
 assert.match(posts[0].question,/Запись HTML напрямую/);assert.match(posts[0].question,/Компонент:/);assert.match(posts[0].question,/src\/a.js/)
 assert.ok(posts[0].question.length<=1000)
 assert.match(document.querySelector('.assistant-context').textContent,/Замечание: Запись HTML напрямую/)
 assert.match(document.querySelector('input[type="search"]').value,/Компонент:/)
 assert.equal(window.history.state?.projectId,'abc-123')
 assert.ok(!window.location.hash.includes('/explain'))
 await navigate(window,'overview');await navigate(window,`assistant/${report.id}/context/1`)
 await new Promise(r=>setTimeout(r,25));assert.equal(posts.filter(p=>p.question).length,1)
})

test('pending analysis shows waiting AI while disabled previous run is never labelled failed',async(t)=>{
 const snapshot=analyzeSources('test',[{repository:repo,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'export const x=1;'}]}])
 snapshot.meta.ai={status:'disabled'}
 const {document}=await open(t,{repositories:[repo],snapshot,runs:[{id:1,mode:'static'}],route:'analysis',job:{status:'running',stage:'checks',repositories:[]}})
 await waitFor(()=>document.querySelector('[aria-label="Состояние AI-разбора"]'))
 assert.match(document.querySelector('[aria-label="Состояние AI-разбора"]').textContent,/ожидает завершения проверок текущего запуска/)
 assert.match(document.querySelector('[aria-label="Запуски анализа"]').textContent,/Не запускался/)
 assert.doesNotMatch(document.querySelector('[aria-label="Запуски анализа"]').textContent,/Не получен/)
 assert.match(document.querySelector('.analysis-overview h2').textContent,/Последний завершённый анализ/)
})

test('report library searches full content and partial dates and sorts locally without AI requests',async(t)=>{
 const snapshot=analyzeSources('test',[{repository:repo,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'export const x=1;'}]}])
 const runs=[{id:2,time:new Date(2026,11,4,10).getTime(),reports:[{id:'low',title:'Уточнить документацию',severity:'advice'}]},{id:1,time:new Date(2026,11,3,10).getTime(),reports:[{id:'urgent',title:'Проверить SSL',severity:'critical'}],aiSummary:'Неполадка сертификата'}]
 const {window,document,posts}=await open(t,{repositories:[repo],snapshot,runs,route:'impact'})
 await waitFor(()=>document.querySelectorAll('.report-card').length===2)
 const input=document.querySelector('.report-search input')
 async function search(value){Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new window.Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,25))}
 await search('сертификата');assert.equal(document.querySelectorAll('.report-card').length,1);assert.match(document.querySelector('.report-card h2').textContent,/№ 1/)
 await search('3.12');assert.equal(document.querySelectorAll('.report-card').length,1)
 await search('');assert.match(document.querySelector('.report-card h2').textContent,/№ 2/)
 const sort=document.querySelector('.report-sort select');sort.value='severity';sort.dispatchEvent(new window.Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,25))
 assert.match(document.querySelector('.report-card h2').textContent,/№ 1/)
 assert.deepEqual(posts,[])
})

// Skipped: backend has no POST /projects/:id/disconnect yet (see DISCONNECT_SUPPORTED in ConnectedRepositories.jsx).
test.skip('disconnect requires confirmation, removes stale map and preserves saved AI documents without generation',async(t)=>{
 const snapshot=analyzeSources('test',[{repository:repo,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'export const x=1;'}]}])
 snapshot.aiSummary='Сохранённая расшифровка';snapshot.meta.ai={status:'completed'}
 const {window,document,posts,errors}=await open(t,{repositories:[repo],snapshot})
 await navigate(window,'repositories')
 ;[...document.querySelectorAll('button')].find(b=>b.textContent==='Отключить').click()
 await waitFor(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Да'))
 assert.equal(posts.length,0)
 ;[...document.querySelectorAll('button')].find(b=>b.textContent==='Да').click()
 await waitFor(()=>document.querySelector('input[type="url"]'))
 await navigate(window,'map');assert.equal(document.querySelector('.react-flow'),null)
 await navigate(window,'impact/document/analysis-1')
 await waitFor(()=>document.querySelector('.engineering-report'))
 assert.match(document.querySelector('.engineering-report').textContent,/Сохранённая расшифровка/)
 assert.deepEqual(posts,[{disconnect:true}]);assert.deepEqual(errors,[])
})

test('new project connection automatically analyzes source and opens the generated graph', async (t) => {
  const { window, document, posts, errors } = await open(t)
  assert.ok(document.querySelector('input[type="url"]'))
  await navigate(window, 'repositories')
  const input = document.querySelector('input[type="url"]')
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, repo.url)
  input.dispatchEvent(new window.Event('input', { bubbles: true }))
  document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
  await waitFor(() => window.location.pathname === '/overview' && document.querySelector('.analysis-metadata'))
  await navigate(window, 'map')
  await waitFor(() => document.querySelectorAll('.react-flow__node-component').length === 3)
  assert.deepEqual(posts, [{ url: repo.url }])
  assert.ok(document.querySelector('.react-flow'))
  window.location.hash = `/map/repo-1`
  await waitFor(() => document.querySelector('.node-panel h2'))
  assert.match(document.querySelector('.node-panel').textContent, /owner\/repo/)
  await navigate(window, 'repositories')
  assert.match(document.querySelector('.workspace').textContent, /owner\/repo/)
  for (const page of ['map', 'analysis', 'impact', 'assistant', 'docs']) {
    await navigate(window, page)
    assert.ok(document.querySelector('.workspace h1'))
  }
  await navigate(window, 'findings')
  assert.match(document.querySelector('.workspace').textContent, /Ошибка синтаксиса/)
  assert.deepEqual(errors, [])
})

test('project list exposes opening, rename save/cancel and confirmed deletion', async (t) => {
  const { window, document, errors } = await open(t, { list: true })
  assert.equal(document.querySelector('.project-open').getAttribute('href'), '?project=abc-123#/overview')
  const button = (text) => [...document.querySelectorAll('button')].find((item) => item.textContent === text)
  button('Переименовать').click()
  await waitFor(() => button('Отмена'))
  button('Отмена').click()
  await waitFor(() => button('Переименовать'))
  button('Переименовать').click()
  await waitFor(() => document.querySelector('.project-management input'))
  const input = document.querySelector('.project-management input')
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'Переименованный проект')
  input.dispatchEvent(new window.Event('input', { bubbles: true }))
  document.querySelector('.project-management form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
  await waitFor(() => document.querySelector('.project-open strong')?.textContent === 'Переименованный проект')
  window.confirm = () => false; button('Удалить').click()
  assert.ok(document.querySelector('.project-open'))
  window.confirm = () => true; button('Удалить').click()
  await waitFor(() => document.body.textContent.includes('У вас пока нет проектов.'))
  assert.deepEqual(errors, [])
})

test('previously connected repository builds a graph with one click', async (t) => {
  const { window, document, errors } = await open(t, { repositories: [repo] })
  document.querySelector('.topbar-actions button').click()
  await waitFor(() => document.querySelector('.analysis-metadata'))
  await navigate(window, 'map')
  await waitFor(() => document.querySelector('.react-flow__node'))
  assert.deepEqual(errors, [])
})

test('saved source snapshot opens after reload and large graph is not clipped', async (t) => {
  const files = Array.from({ length: 35 }, (_, i) => ({ path: `folder${i}/index.js`, text: 'export const value = 1;' }))
  const snapshot = analyzeSources('saved', [{ repository: repo, commit: 'a'.repeat(40), paths: files.map((f) => f.path), files }])
  const { window, document, errors } = await open(t, { repositories: [repo], snapshot })
  await navigate(window, 'map')
  await waitFor(() => document.querySelectorAll('.react-flow__node-component').length === snapshot.nodes.length)
  assert.ok(document.querySelector('.architecture-canvas'))
  assert.deepEqual(errors, [])
})

test('legacy multi-repository snapshots retain both repositories during navigation', async (t) => {
  const second = { ...repo, id: 2, fullName: 'owner/second', url: 'https://github.com/owner/second' }
  const { window, document, errors } = await open(t, { repositories: [repo, second] })
  document.querySelector('.topbar-actions button').click()
  await waitFor(() => document.querySelector('.analysis-metadata'))
  await navigate(window, 'repositories')
  assert.ok(document.querySelector('a[href="https://github.com/owner/second"]'))
  assert.equal(document.querySelector('input[type="url"]'), null)
  await navigate(window, 'overview')
  assert.match(document.querySelector('.workspace').textContent, /owner\/second/)
  assert.deepEqual(errors, [])
})

test('source viewer, file dependency graph, documentation and source search are connected', async (t) => {
  const files = [{ path: 'src/main.js', text: "import '../lib/util.js';" }, { path: 'lib/util.js', text: 'export const value = 1;' }]
  const snapshot = analyzeSources('saved', [{ repository: repo, commit: 'a'.repeat(40), paths: files.map((f) => f.path), files }])
  const { window, document, errors } = await open(t, { repositories: [repo], snapshot })
  const source = snapshot.sourceFiles.find((f) => f.name === 'src/main.js')
  window.location.hash = `/source/${source.repo}/${source.id}`
  await waitFor(() => document.querySelector('pre code'))
  assert.equal(document.querySelector('pre code').textContent, source.code)
  window.location.hash = `/code/${source.repo}/${source.id}`
  await waitFor(() => document.querySelector('.file-graph'))
  assert.match(document.querySelector('.file-graph').textContent, /lib\/util.js/)
  window.location.hash = `/docs/${snapshot.documents[0].id}`
  await waitFor(() => document.querySelector('.page-heading h2')?.textContent === 'Структура репозитория')
  await navigate(window, 'assistant')
  ;[...document.querySelectorAll('button')].find(b=>b.textContent==='Локальный поиск').click()
  await waitFor(()=>document.querySelector('[aria-pressed="true"]')?.textContent==='Локальный поиск')
  const example = [...document.querySelectorAll('button')].find((b) => b.textContent === 'import')
  example.click()
  await waitFor(() => document.querySelector('.search-results'))
  assert.match(document.querySelector('.search-results').textContent, /src\/main.js/)
  assert.deepEqual(errors, [])
})

test('GitHub failure displays actionable error and keeps connected repository', async (t) => {
  const { document, errors } = await open(t, { repositories: [repo], analysisError: true })
  document.querySelector('.topbar-actions button').click()
  await waitFor(() => document.querySelector('[role="alert"]'))
  assert.match(document.querySelector('[role="alert"]').textContent, /GitHub недоступен/)
  assert.ok(document.querySelector('a[href="https://github.com/owner/repo"]'))
  assert.equal(document.querySelector('.topbar-actions button').disabled, false)
  assert.deepEqual(errors, [])
})

test('already connected project opens overview immediately, with no snapshot or analysis runs', async (t) => {
  const { document, errors } = await open(t, { repositories: [repo] })
  assert.match(document.querySelector('.workspace').textContent, /owner\/repo/)
  assert.equal(document.querySelector('input[type="url"]'), null)
  assert.deepEqual(errors, [])
})

test('connected project shows repository without allowing URL replacement', async (t) => {
  const { window, document, errors } = await open(t, { repositories: [repo] })
  await navigate(window, 'repositories')
  assert.equal(document.querySelector('input[type="url"]'), null)
  assert.ok(document.querySelector('a[href="https://github.com/owner/repo"]'))
  assert.deepEqual(errors, [])
})

test('Дополнить opens the form, adds another repository and refreshes the analysis', async (t) => {
  const { window, document, errors } = await open(t, { repositories: [repo] })
  await navigate(window, 'repositories')
  const add = [...document.querySelectorAll('button')].find((button) => button.textContent === 'Дополнить')
  assert.ok(add); add.click()
  await waitFor(() => document.querySelector('input[type="url"]'))
  const input = document.querySelector('input[type="url"]')
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'https://github.com/owner/second')
  input.dispatchEvent(new window.Event('input', { bubbles: true }))
  document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
  await waitFor(() => document.querySelector('.analysis-metadata'))
  await navigate(window, 'repositories')
  assert.ok(document.querySelector('a[href="https://github.com/owner/second"]'))
  assert.equal(document.querySelector('.breadcrumb'), null)
  assert.equal(document.querySelectorAll('.sidebar .nav-link').length,7); assert.ok(document.querySelector('.sidebar a[href="#/assistant"]'))
  assert.deepEqual(errors, [])
})

test('server starts checks on connection and UI polls completion with actual test counts', async t => {
  const { window, document, errors } = await open(t, { background: true })
  const input = document.querySelector('input[type="url"]')
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, repo.url)
  input.dispatchEvent(new window.Event('input', { bubbles: true }))
  document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
  await waitFor(() => document.querySelector('.verification-panel'))
  await waitFor(() => document.querySelector('.verification-counts')?.textContent.includes('Тестов: 2'))
  assert.equal(window.location.pathname, '/analysis')
  assert.match(document.querySelector('.verification-counts').textContent, /Упало: 1/)
  const expand = [...document.querySelectorAll('button')].find(b => b.textContent === 'Раскрыть проверки')
  expand.click()
  await waitFor(() => document.querySelector('.test-case-details')?.open)
  assert.equal(document.querySelectorAll('.test-case-list > li').length, 2)
  assert.match(document.querySelector('.test-case-list').textContent, /Проверка ошибки/)
  assert.deepEqual(errors, [])
})

test('source coverage lists all files with paging and keeps read-only languages separate', async t => {
  const files = Array.from({length: 65}, (_,i) => ({path:`src/file${String(i).padStart(3,'0')}.js`,text:'export const value = 1;'}))
  files.push({path:'worker.py',text:'print(1)'})
  const snapshot = analyzeSources('coverage',[{repository:repo,commit:'a'.repeat(40),paths:files.map(f=>f.path),files}])
  const {window,document,errors} = await open(t,{repositories:[repo],snapshot})
  await navigate(window,'analysis')
  const coverage = document.querySelector('[aria-label="Покрытие исходников"]')
  assert.ok(coverage)
  assert.match(coverage.querySelector('.coverage-legend').textContent,/Синтаксис проверен: 65/)
  assert.ok(coverage.querySelector('.coverage-bar'))
  assert.equal(coverage.querySelector('.coverage-summary'),null)
  assert.match(coverage.textContent,/Прочитан без проверки синтаксиса: 1/)
  assert.equal(coverage.querySelectorAll('tbody tr').length,50)
  const next = [...coverage.querySelectorAll('button')].find(b=>b.textContent==='Далее')
  next.click()
  await waitFor(()=>coverage.querySelectorAll('tbody tr').length===16)
  const input = coverage.querySelector('input')
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,'worker.py')
  input.dispatchEvent(new window.Event('input',{bubbles:true}))
  await waitFor(()=>coverage.querySelectorAll('tbody tr').length===1)
  assert.match(coverage.querySelector('tbody').textContent,/без проверки синтаксиса/)
  const search = async text => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,text)
    input.dispatchEvent(new window.Event('input',{bubbles:true}))
  }
  await search('owner/repo')
  await waitFor(()=>coverage.querySelectorAll('tbody tr').length===50)
  assert.ok([...coverage.querySelectorAll('tbody th')].every(cell=>cell.textContent.includes('owner/repo/')))
  coverage.querySelector('.file-coverage-table').scrollTop=200
  await search('  SRC\\FILE064.JS  ')
  await waitFor(()=>coverage.querySelectorAll('tbody tr').length===1)
  assert.match(coverage.querySelector('tbody').textContent,/src\/file064.js/)
  assert.equal(coverage.querySelector('.file-coverage-table').scrollTop,0)
  await search('')
  await waitFor(()=>coverage.querySelectorAll('tbody tr').length===50)

  assert.deepEqual(errors,[])
})

test('existing demo project still opens its original overview', async (t) => {
  const snapshot = JSON.parse(await readFile(new URL('../../backend/data/omega.json', import.meta.url), 'utf8'))
  const { document, errors } = await open(t, { snapshot })
  assert.match(document.querySelector('.workspace').textContent, /центральные компоненты/)
  assert.ok(document.querySelector('.stats-grid'))
  assert.deepEqual(errors, [])
})

test('seven primary sections preserve legacy routes and AI refresh does not rerun checks', async t => {
  const snapshot=analyzeSources('navigation',[{repository:repo,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'const x=1;'}]}])
  snapshot.meta.ai={provider:'cloudru',status:'unavailable',reason:'Временный сбой'}
  const {window,document,posts,errors}=await open(t,{repositories:[repo],snapshot})
  assert.equal(document.querySelectorAll('.sidebar .nav-link').length,7)
  for(const [page,parent] of [['analysis','repositories'],['source','map'],['impact','assistant'],['docs','assistant'],['changes','changes'],['security','security'],['findings','findings']]){
    await navigate(window,page)
    assert.equal(document.querySelector('.sidebar .nav-link[data-active="true"]').dataset.section,parent)
    if(['repositories','map','assistant'].includes(parent)) {
      assert.equal(document.querySelector(`.sidebar .nav-parent[data-section="${parent}"]`).getAttribute('aria-expanded'),'true')
      assert.equal(document.querySelector('.sidebar .nav-sub-link[aria-current="page"]').getAttribute('href'),'#/'+page)
    }
    assert.equal(document.querySelector('.workspace-tabs'),null)
  }
  await navigate(window,'impact/document/analysis-1')
  const retry=[...document.querySelectorAll('button')].find(b=>b.textContent==='Повторить')
  retry.click();await waitFor(()=>document.body.textContent.includes('Повторный разбор сохранённых проверок.'))
  assert.deepEqual(posts,[{aiOnly:true}]);assert.deepEqual(errors,[])
})

test('invalid historical analysis never shows latest checks; source viewer is numbered and safely escaped',async t=>{
  const snapshot=analyzeSources('history-safe',[{repository:repo,commit:'a'.repeat(40),paths:['a.js'],files:[{path:'a.js',text:'export const x=1;'}]}])
  const source=snapshot.sourceFiles[0];source.code='const html = "<img src=x onerror=alert(1)>";\nexport default html;'
  const {window,document,errors}=await open(t,{repositories:[repo],snapshot,runs:[{id:1,summary:'LATEST_ONLY',verification:{repositories:[]}}]})
  window.location.hash='/analysis/999'
  await waitFor(()=>document.body.textContent.includes('запуск не найден'))
  assert.equal(document.querySelector('.verification-panel'),null)
  assert.equal(document.querySelector('.analysis-overview').textContent.includes('LATEST_ONLY'),false)
  window.location.hash=`/source/${source.repo}/${source.id}/2`
  await waitFor(()=>document.querySelector('.source-code-line.is-focused'))
  assert.equal(document.querySelector('pre code').textContent,source.code)
  assert.equal(document.querySelector('pre img'),null)
  assert.equal(document.querySelector('.source-code-line.is-focused').dataset.line,'2')
  assert.deepEqual(errors,[])
})
test('saved historical run never substitutes current coverage or AI explanation',async t=>{
  const snapshot=analyzeSources('history',[{repository:repo,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'const x=1;'}]}])
  snapshot.aiSummary='Текущий результат';snapshot.meta.ai={status:'completed'}
  const runs=[{id:2,summary:'Новый запуск',reports:[]},{id:1,summary:'Старый запуск',ai:{status:'completed'},aiSummary:'Старое объяснение',coverage:{treeFilesSeen:20,filesRead:5,syntaxCheckedFiles:2,readOnlyFiles:3},reports:[]}]
  const {window,document}=await open(t,{repositories:[repo],snapshot,runs})
  window.location.hash='/analysis/1'
  await waitFor(()=>document.querySelector('main').dataset.page==='analysis')
  assert.match(document.querySelector('[aria-label="Покрытие исходников"]').textContent,/Синтаксис проверен: 2/)
  assert.equal(document.body.textContent.includes('Текущий результат'),false)
  assert.equal(document.querySelector('[aria-label="AI-разбор результатов"]'),null)
  window.location.hash='/impact/run/1'
  await waitFor(()=>document.querySelector('[aria-label="AI-разбор результатов"]')?.textContent.includes('Старое объяснение'))
  assert.equal(document.body.textContent.includes('Текущий результат'),false)
})
test('graph color mode preserves node positions and viewport without category frames',async t=>{
  const snapshot=analyzeSources('graph',[{repository:repo,commit:'a'.repeat(40),paths:['routes/a.js','views/a.pug'],files:[{path:'routes/a.js',text:'const x=1;'},{path:'views/a.pug',text:'p Example'}]}])
  const {window,document}=await open(t,{repositories:[repo],snapshot})
  await navigate(window,'map');await waitFor(()=>document.querySelector('.react-flow__node-component'))
  await waitFor(()=>document.querySelector('.react-flow__viewport').style.transform!=='translate(0px) scale(1)')
  const positions=[...document.querySelectorAll('.react-flow__node-component')].map(n=>n.style.transform)
  const viewport=document.querySelector('.react-flow__viewport').style.transform
  assert.equal(document.querySelector('.map-settings .map-modes'),null)
  assert.ok(document.querySelector('.map-content .map-modes'));assert.equal(document.querySelector('.react-flow__node-category'),null);assert.ok(document.querySelector('.architecture-toolbar .map-settings-filters'));assert.ok(document.querySelector('.map-footer .compact-map-legend'))
  const button=[...document.querySelectorAll('button')].find(b=>b.textContent==='По критичности')
  button.click();await waitFor(()=>button.getAttribute('aria-pressed')==='true')
  assert.deepEqual([...document.querySelectorAll('.react-flow__node-component')].map(n=>n.style.transform),positions)
  assert.equal(document.querySelector('.react-flow__viewport').style.transform,viewport)
})

test('sidebar disclosures support keyboard and child links keep project and active parent',async t=>{
  const {window,document,errors}=await open(t)
  const parent=document.querySelector('.sidebar button[data-section="repositories"]')
  parent.focus();parent.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))
  await waitFor(()=>parent.getAttribute('aria-expanded')==='true')
  assert.equal(window.location.pathname,'/overview')
  const list=document.getElementById(parent.getAttribute('aria-controls'))
  parent.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))
  assert.equal(document.activeElement,list.querySelector('a'))
  list.querySelector('a[href="#/analysis"]').click()
  await waitFor(()=>document.querySelector('main').dataset.page==='analysis')
  assert.equal(window.location.search,''); assert.equal(window.history.state.projectId,'abc-123')
  assert.equal(parent.dataset.active,'true');assert.equal(parent.getAttribute('aria-expanded'),'true')
  assert.equal(list.querySelector('[aria-current="page"]').textContent,'Анализ')
  const other=document.querySelector('.sidebar button[data-section="map"]');other.click()
  await waitFor(()=>other.getAttribute('aria-expanded')==='true')
  assert.equal(list.hidden,false);assert.equal(parent.getAttribute('aria-expanded'),'true');assert.equal(parent.dataset.active,'true')
  document.getElementById(other.getAttribute('aria-controls')).querySelector('a').dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}))
  await waitFor(()=>other.getAttribute('aria-expanded')==='false')
  assert.equal(document.activeElement,other)
  assert.equal(document.querySelectorAll('.sidebar .nav-parent').length,3)
  assert.deepEqual(errors,[])
})

test('direct nested links restore matching sidebar section on fresh load',async t=>{
  const snapshot=analyzeSources('deep',[{repository:repo,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'const x=1;'}]}])
  for(const [route,parent,page] of [['analysis/1','repositories','analysis'],['map/'+snapshot.nodes[0].id,'map','map'],['impact','assistant','impact']]) {
    const {document,errors}=await open(t,{repositories:[repo],snapshot,route})
    const button=document.querySelector(`.sidebar button[data-section="${parent}"]`)
    assert.equal(button.getAttribute('aria-expanded'),'true')
    assert.equal(button.dataset.active,'true')
    assert.equal(document.querySelector('.sidebar .nav-sub-link[aria-current="page"]').getAttribute('href'),'#/'+page)
    assert.equal(document.querySelector('.workspace-tabs'),null)
    if(page==='map') { assert.ok(document.querySelector('.map-content .map-modes'));assert.ok(document.querySelector('[aria-label="Выбранный компонент"]')) }
    assert.deepEqual(errors,[])
  }
})

test('mobile drawer expands parents without closing and closes after choosing a child',async t=>{
  const {window,document,errors}=await open(t)
  const dialog=document.querySelector('#mobile-menu')
  dialog.showModal=function(){this.open=true}
  dialog.close=function(){this.open=false;this.dispatchEvent(new window.Event('close'))}
  document.querySelector('.menu-toggle').click()
  await waitFor(()=>dialog.open)
  const parent=dialog.querySelector('[data-section="assistant"]');parent.click()
  await waitFor(()=>parent.getAttribute('aria-expanded')==='true')
  assert.equal(dialog.open,true)
  dialog.querySelector('a[href="#/docs"]').click()
  await waitFor(()=>document.querySelector('main').dataset.page==='docs')
  assert.equal(dialog.open,false)
  assert.equal(document.querySelector('.menu-toggle').getAttribute('aria-expanded'),'false')
  assert.equal(parent.getAttribute('aria-expanded'),'true')
  assert.equal(document.activeElement,document.querySelector('main'))
  const controls=[...document.querySelectorAll('.nav-parent')].map(e=>e.getAttribute('aria-controls'))
  assert.equal(new Set(controls).size,controls.length)
  assert.deepEqual(errors,[])
})

test('Changes models only selected dependencies; Security and Analysis exclude general AI report',async t=>{
  const snapshot=analyzeSources('scope',[{repository:repo,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'const x=1;'}]}])
  snapshot.nodes=['a','b','c','d'].map(id=>({id,name:'Component '+id,type:'module',role:'module',description:'Source directory'}))
  snapshot.edges=[{id:'ba',from:'b',to:'a',relationKind:'import',confidence:1},{id:'cb',from:'c',to:'b',relationKind:'import',confidence:1}]
  const report=(id,title,findingType)=>({id,title,node:'a',affected:['a'],description:'Evidence description',origin:'static',findingType,severity:'medium',status:'POTENTIAL',evidence:[]})
  snapshot.reports=[report('quality','Quality-only finding','code_quality'),report('security','Security-only finding','potential_vulnerability'),report('impact','Selected change impact','change_impact')]
  snapshot.aiSummary='GLOBAL_AI_EXPLANATION';snapshot.meta.ai={status:'completed'}
  const {window,document,errors}=await open(t,{repositories:[repo],snapshot})
  await navigate(window,'changes')
  assert.equal(document.querySelector('[aria-label="AI-разбор результатов"]'),null)
  assert.equal(document.querySelector('.impact-tools'),null)
  assert.equal(document.querySelector('.changes-page .architecture-canvas'),null)
  assert.equal(document.body.textContent.includes('Quality-only finding'),false)
  const select=document.querySelector('.change-component select')
  select.value='a';select.dispatchEvent(new window.Event('change',{bubbles:true}))
  await waitFor(()=>document.querySelector('.impact-counts')?.textContent.includes('Прямых зависимых: 1'))
  assert.match(document.querySelector('.impact-counts').textContent,/Транзитивно затронутых: 1/)
  assert.equal(document.querySelector('[aria-label="Связанные отчёты о последствиях"]').textContent.includes('Selected change impact'),true)
  assert.equal(document.querySelector('.changes-page').textContent.includes('Quality-only finding'),false)
  assert.equal(document.querySelector('.changes-page').textContent.includes('GLOBAL_AI_EXPLANATION'),false)
  assert.ok(document.querySelector('.changes-page a[href="#/map/a"]'))
  await navigate(window,'security')
  assert.equal(document.querySelector('.workspace').textContent.includes('Quality-only finding'),false)
  assert.equal(document.querySelector('.workspace').textContent.includes('Security-only finding'),true)
  assert.equal(document.querySelector('[aria-label="AI-разбор результатов"]'),null)
  assert.equal(document.querySelector('.workspace').textContent.includes('Общий отчёт и репозитории'),false)
  await navigate(window,'analysis')
  assert.equal(document.querySelector('[aria-label="AI-разбор результатов"]'),null)
  assert.equal(document.querySelector('.impact-tools'),null)
  assert.ok(document.querySelector('a[href="#/impact"]'))
  await navigate(window,'impact')
  assert.equal(document.querySelector('[aria-label="AI-разбор результатов"]'),null)
  await navigate(window,'impact/findings')
  assert.equal(document.querySelectorAll('.report-row').length,3)
  await navigate(window,'impact/document/analysis-1');assert.ok([...document.querySelectorAll('button')].find(b=>b.textContent==='Повторить'))
  assert.deepEqual(errors,[])
})

test('report library opens saved full documents without requests or provider statistics; security starts only on click',async t=>{
  const snapshot=analyzeSources('library',[{repository:repo,commit:'a'.repeat(40),paths:['a.js'],files:[{path:'a.js',text:'export const x=1;'}]}])
  snapshot.aiSummary='SAVED_EXPLANATION';snapshot.meta.ai={status:'completed',provider:'PRIVATE_PROVIDER',usage:{total_tokens:999}}
  const {window,document,posts,errors}=await open(t,{repositories:[repo],snapshot})
  await navigate(window,'impact')
  assert.ok(document.querySelector('.document-library'))
  assert.equal(document.querySelector('[aria-label="AI-разбор результатов"]'),null)
  document.querySelector('.document-library a').click()
  await waitFor(()=>document.querySelector('.engineering-report'))
  assert.match(document.querySelector('.engineering-report').textContent,/SAVED_EXPLANATION/)
  assert.equal(document.body.textContent.includes('PRIVATE_PROVIDER'),false)
  assert.match(document.querySelector('.engineering-report').textContent,/Ограничения/)
  assert.deepEqual(posts,[])
  await navigate(window,'security')
  const original=window.fetch,requests=[]
  window.fetch=(url,options)=>{requests.push({url,body:options?.body?JSON.parse(options.body):null});return original(url,options)}
  assert.deepEqual(requests,[])
  ;[...document.querySelectorAll('button')].find(b=>b.textContent==='Запустить аудит').click()
  await waitFor(()=>requests.length>0)
  assert.equal(requests[0].body.mode,'SECURITY');assert.equal(requests[0].body.background,true)
  assert.deepEqual(errors,[])
})


test('report recommendations open the saved problem in Findings with its solution and active navigation',async t=>{
  const snapshot=analyzeSources('history',[{repository:repo,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'const x=1;'}]}])
  const problem={id:'saved-problem',title:'Проблема старого отчёта',description:'Сохранённое описание',recommendation:'Сохранённое решение',severity:'advice',findingType:'recommendation',repository:repo.fullName,affected:[],evidence:[]}
  const runs=[{id:2,reports:[]},{id:1,reports:[problem]}]
  const {window,document,errors}=await open(t,{repositories:[repo],snapshot,runs})
  await navigate(window,'impact/document/analysis-1')
  const card=document.querySelector('.report-finding-card')
  assert.ok(card);assert.equal(card.textContent.includes('null:null'),false)
  const link=card.querySelector('.report-finding-action')
  assert.equal(link.textContent,'Открыть проблему →')
  window.location.hash=link.getAttribute('href')
  await waitFor(()=>document.querySelector('.impact-document'))
  assert.match(document.querySelector('.impact-document').textContent,/Сохранённое решение/)
  assert.equal(document.querySelector('main').dataset.page,'findings')
  assert.equal(document.querySelector('.nav-link[aria-current="page"]').dataset.section,'findings')
  const back=document.querySelector('.impact-document-page > a')
  window.location.hash=back.getAttribute('href')
  await waitFor(()=>document.querySelector('.report-row'))
  assert.match(document.querySelector('.report-row').textContent,/Проблема старого отчёта/)
  assert.deepEqual(errors,[])
})


test('assistant request survives leaving its page and new dialogue preserves previous answers',async t=>{
 const snapshot=analyzeSources('memory',[{repository:repo,commit:'a'.repeat(40),paths:['src/a.js'],files:[{path:'src/a.js',text:'export const x=1;'}]}])
 let release;const assistantReply=new Promise(resolve=>{release=resolve})
 const {window,document,posts,errors}=await open(t,{repositories:[repo],snapshot,route:'assistant',assistantReply})
 const input=document.querySelector('input[type="search"]')
 Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,'Объясни кратко')
 input.dispatchEvent(new window.Event('input',{bubbles:true}))
 await new Promise(r=>setTimeout(r,10));document.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}))
 await waitFor(()=>document.querySelector('button[type="submit"]').disabled)
 await navigate(window,'overview');await navigate(window,'assistant')
 assert.match(document.querySelector('button[type="submit"]').textContent,/Ожидаем/)
 release();await waitFor(()=>document.querySelector('[aria-label="Диалог с ИИ"]').textContent.includes('Компонент обрабатывает запросы'))
 await navigate(window,'docs');await navigate(window,'assistant')
 assert.match(document.querySelector('[aria-label="Диалог с ИИ"]').textContent,/Объясни кратко/)
 document.querySelector('.assistant-dialog-heading button').click()
 await waitFor(()=>!document.querySelector('[aria-label="Диалог с ИИ"]').textContent.includes('Компонент обрабатывает запросы'))
 const history=document.querySelector('.assistant-history select');history.value='legacy';history.dispatchEvent(new window.Event('change',{bubbles:true}))
 await waitFor(()=>document.querySelector('[aria-label="Диалог с ИИ"]').textContent.includes('Компонент обрабатывает запросы'))
 assert.equal(posts.length,1);assert.deepEqual(errors,[])
})
