import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { remotes } from '../src/integrations/git.client.js'
import { gitFixture } from './git-fixture.js'

const directory = mkdtempSync(join(tmpdir(), 'portagraph-http-'))
process.env.PORTAGRAPH_DATA_DIR = directory
process.env.ENABLE_DEMO_ACCOUNTS = 'true'
const { createApp } = await import('../src/app.js')
const { seedDemoAccounts } = await import('../src/bootstrap/seed-demo.js')

test('HTTP: registration, ownership, GitHub connection, persisted analysis, confirmations and logout', async (t) => {
  await seedDemoAccounts()
  const server = createApp()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const originalFetch = globalThis.fetch, originalRemote = remotes.github
  t.after(async () => {
    remotes.github = originalRemote
    await new Promise((resolve) => server.close(resolve))
    assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
    rmSync(directory, { recursive: true })
  })
  const base = `http://127.0.0.1:${server.address().port}/api/`
  let cookie = ''
  async function api(path, body, session = cookie) {
    const response = await originalFetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Cookie: session }, body: body === undefined ? undefined : JSON.stringify(body) })
    return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
  assert.equal((await api('projects')).status, 401)
  const registration = await api('register', { username: 'testuser', password: 'TestPassword123456' })
  assert.equal(registration.status, 201)
  cookie = registration.cookie
  assert.ok(cookie)
  assert.equal((await api('session')).data.user.username, 'testuser')
  const created = await api('projects', { name: 'HTTP Test' })
  const endpoint = `projects/${created.data.project.id}`
  assert.equal(created.status, 201)
  assert.equal((await api(endpoint)).data.snapshot, null)
  assert.equal((await api(`${endpoint}/repositories`, { url: 'https://evil.test/repo' })).status, 400)
  const fixture = gitFixture({ 'src/main.js': 'const invalid = ;' })
  remotes.github = () => fixture
  assert.equal((await api(`${endpoint}/repositories`, { url: 'https://github.com/owner/test' })).status, 201)
  assert.equal((await api(`${endpoint}/repository`, { url: 'https://github.com/OWNER/test.git' })).status, 200)
  assert.equal((await api(`${endpoint}/repository`, { url: 'https://github.com/owner/other' })).status, 409)
  const analyzed = await api(`${endpoint}/analysis`, {})
  assert.equal(analyzed.status, 201)
  assert.equal(analyzed.data.snapshot.reports[0].title, 'Ошибка синтаксиса')
  assert.ok(analyzed.data.snapshot.nodes.length)
  assert.equal(analyzed.data.project.runs[0].counts.nodes, analyzed.data.snapshot.nodes.length)
  const saved = await api(endpoint)
  assert.equal(saved.data.project.analysisKind, 'source')
  assert.deepEqual(saved.data.snapshot, analyzed.data.snapshot)
  const nodeId = saved.data.snapshot.nodes[0].id
  assert.deepEqual((await api(`${endpoint}/confirmations`, { nodeId })).data.confirmed, [nodeId])
  const second = await api('register', { username: 'otheruser', password: 'OtherPassword123456' }, '')
  assert.equal((await api(endpoint, undefined, second.cookie)).status, 404)
  assert.equal((await api(`${endpoint}/analysis`, {}, second.cookie)).status, 404)
  assert.equal((await api(`${endpoint}/repository`, { url: 'https://github.com/owner/test' }, second.cookie)).status, 404)
  assert.equal((await api(`${endpoint}/confirmations`, { nodeId }, second.cookie)).status, 404)
  assert.equal((await api(`${endpoint}/rename`, { name: 'Чужое имя' }, second.cookie)).status, 404)
  assert.equal((await api(`${endpoint}/delete`, {}, second.cookie)).status, 404)
  assert.equal((await api(`${endpoint}/rename`, { name: ' ' })).status, 400)
  assert.equal((await api(`${endpoint}/rename`, { name: 'Новое название' })).data.project.name, 'Новое название')
  assert.equal((await api(endpoint)).data.project.name, 'Новое название')
  assert.equal((await api(endpoint)).data.snapshot.nodes.length, analyzed.data.snapshot.nodes.length)
  assert.equal((await api('logout', {})).status, 200)
  assert.equal((await api('projects')).status, 401)
  const login = await api('login', { username: 'testuser', password: 'TestPassword123456' }, '')
  assert.equal(login.status, 200)
  assert.equal((await api(endpoint, undefined, login.cookie)).data.snapshot.kind, 'source')
  const demo = await api('login', { username: '123', password: '123' }, '')
  const demoProject = await api('projects', { name: 'New independent project' }, demo.cookie)
  assert.equal((await api(`projects/${demoProject.data.project.id}`, undefined, demo.cookie)).data.snapshot, null)
  const omegaUser = await api('login', { username: 'nastya', password: 'nastya123' }, '')
  const omegaProjects = await api('projects', undefined, omegaUser.cookie)
  const omega = omegaProjects.data.projects.find((project) => project.kind === 'demo')
  assert.ok(omega)
  assert.equal((await api(`projects/${omega.id}`, undefined, omegaUser.cookie)).data.snapshot.name, 'Omega Max')
  const restarted = createApp()
  await new Promise((resolve) => restarted.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => restarted.close(resolve)))
  const afterRestart = await originalFetch(`http://127.0.0.1:${restarted.address().port}/api/${endpoint}`, { headers: { Cookie: login.cookie } })
  assert.equal(afterRestart.status, 200)
  assert.equal((await afterRestart.json()).snapshot.meta.kind, 'real')
  process.env.ENABLE_DEMO_ACCOUNTS = 'false'
  assert.equal((await api('login', { username: '123', password: '123' }, '')).status, 401)
  assert.equal((await api('projects', undefined, demo.cookie)).status, 401)
  assert.equal((await api(`${endpoint}/delete`, {}, login.cookie)).status, 200)
  assert.equal((await api(endpoint, undefined, login.cookie)).status, 404)
  assert.ok(!(await api('projects', undefined, login.cookie)).data.projects.some((project) => project.id === created.data.project.id))
})
