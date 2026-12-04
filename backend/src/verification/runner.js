import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { execute } from './process.js'
import { normalizeFindings, executionOutcome } from './report-adapters.js'
import { parseRepositoryUrl } from '../integrations/github.client.js'
import { redact } from '../analysis/file-selection.js'

const image = () => process.env.RUNNER_IMAGE || 'portagraph-checker:1'
const storage = path.resolve(fileURLToPath(new URL('../../bd/runner/', import.meta.url)))
const labels = { source: 'Загрузка полного снимка', python_syntax: 'Собственный анализ Python', semgrep: 'Semgrep: проверка кода', gitleaks: 'Gitleaks: поиск секретов', osv: 'OSV: зависимости', inspect: 'Определение команд', install: 'Установка зависимостей', test: 'Тесты', lint: 'ESLint / lint проекта', typecheck: 'Проверка типов', tsc: 'Проверка TypeScript', build: 'Сборка' }
function parse(result) { if (result.reason) throw Error(result.reason); return JSON.parse(result.output) }
const safeLog = text => redact(String(text ?? '')).replace(/\x1b\[[0-9;]*m/g, '').slice(-2500)
export async function verifyRepository(input, { signal, securityOnly = false, onProgress = () => {}, exec = execute, fetchImpl = fetch } = {}) {
  const result = { repository: input.repository.fullName, repositoryId: input.repository.id, commit: input.commit, steps: [], projects: [] }
  const publish = () => onProgress(structuredClone(result))
  if (process.env.RUNNER_ENABLED === 'false') { result.steps.push({ tool: 'runner', label: 'Исполнитель проверок', status: 'unavailable', message: 'Исполнитель отключён в настройках.' }); return result }
  const ready = await exec('docker', ['image', 'inspect', image()], { timeout: 10000, signal })
  if (ready.code !== 0 || ready.reason) {
    result.steps.push({ tool: 'runner', label: 'Исполнитель проверок', status: 'unavailable', message: 'Запустите Docker Desktop и выполните node scripts/prepare-runner.mjs. Статический анализ сохранён.' }); publish(); return result
  }
  await mkdir(storage, { recursive: true })
  const directory = await mkdtemp(path.join(storage, 'job-'))
  const volume = `portagraph-${randomUUID()}`, containers = new Set()
  let volumeCreated = false
  let caseBudget = 150000
  const run = async (command, { network = false, writable = false, timeout = 90000, mounts = [] } = {}) => {
    const name = `portagraph-${randomUUID()}`; containers.add(name)
    try {
      return await exec('docker', ['run', '--rm', '--name', name, '--label', 'portagraph.runner=true', '--pull=never', '--network', network ? 'bridge' : 'none', '--user', '1000:1000', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--read-only', '--memory=1g', '--memory-swap=1g', '--cpus=1', '--pids-limit=128', '--ulimit', 'nofile=1024:1024', '--tmpfs', '/tmp:rw,nosuid,nodev,size=512m', '--mount', `type=volume,source=${volume},target=/work${writable ? '' : ',readonly'}`, ...mounts, image(), ...command], { timeout, maxBytes: 2000000, signal })
    } finally { await exec('docker', ['rm', '-f', name], { timeout: 10000, maxBytes: 10000 }); containers.delete(name) }
  }
  async function stage(tool, fn, project = null) {
    const step = { tool, label: labels[tool], project, status: 'running', startedAt: Date.now() }; result.steps.push(step); publish()
    try { Object.assign(step, await fn()) } catch { Object.assign(step, { status: signal?.aborted ? 'timeout' : 'error', message: 'Не удалось выполнить проверку; повторите запуск или проверьте окружение.' }) }
    step.durationMs = Date.now() - step.startedAt; if (step.status === 'running') step.status = 'passed'; publish(); return step
  }
  try {
    const created = await exec('docker', ['volume', 'create', '--label', 'portagraph.runner=true', volume], { timeout: 10000, signal })
    if (created.code !== 0) throw Error('volume'); volumeCreated = true
    const source = await stage('source', async () => {
      const { owner, repo } = parseRepositoryUrl(input.repository.url)
      if (!/^[a-f0-9]{40}$/.test(input.commit)) throw Error('commit')
      const response = await fetchImpl(`https://codeload.github.com/${owner}/${repo}/tar.gz/${input.commit}`, { redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45000)]) : AbortSignal.timeout(45000) })
      if (!response.ok) throw Error('archive')
      const chunks = []; let size = 0
      for await (const chunk of response.body) { size += chunk.length; if (size > 25000000) { await response.body.cancel().catch(() => {}); throw Error('archive limit') }; chunks.push(chunk) }
      await writeFile(path.join(directory, 'source.tgz'), Buffer.concat(chunks))
      const unpack = await run(['python3', '/opt/runner/prepare.py'], { writable: true, mounts: ['--mount', `type=bind,source=${directory},target=/input,readonly`], timeout: 45000 })
      if (unpack.code !== 0) throw Error('unpack')
      const info = parse(unpack); return { status: 'passed', files: info.files, bytes: info.bytes, skipped: info.skipped }
    })
    if (source.status !== 'passed') return result
    if (input.files.some(file => file.path.endsWith('.py'))) await stage('python_syntax', async () => {
      const response = await run(['python3', '/opt/runner/python-analysis.py'], { timeout: 90000 })
      if (response.code !== 0 || response.reason) return { status: 'error', message: 'Не удалось разобрать Python-файлы.' }
      const data = parse(response)
      result.pythonAnalysis = { files: data.files, imports: data.imports, python: data.python, partial: data.partial }
      return { status: data.errors.length ? 'issues' : 'passed', filesChecked: data.files.length, partial: data.partial, message: `Синтаксис проверен Python ${data.python}; выполнение программы не производится.`, findings: data.errors.map(error => ({ file: error.file, line: error.line, title: 'Ошибка синтаксиса Python', severity: 'high', description: `${error.message}. Парсер Python ${data.python}; проверьте требуемую проектом версию Python.` })) }
    })
    for (const [tool, command, network] of [
      ['semgrep', ['semgrep', 'scan', '--config', '/opt/runner/rules.yml', '--json', '--metrics=off', '--disable-version-check', '--no-git-ignore', '--max-target-bytes', '1000000', '/work'], false],
      ['gitleaks', ['gitleaks', 'dir', '/work', '--config', '/opt/runner/gitleaks.toml', '--redact=100', '--ignore-gitleaks-allow', '--gitleaks-ignore-path', '/dev/null', '--no-banner', '--no-color', '--report-format', 'json', '--report-path', '/dev/stdout', '--max-target-megabytes', '1'], false],
      ['osv', ['osv-scanner', 'scan', 'source', '-r', '/work', '--format', 'json', '--no-ignore', '--config', '/opt/runner/osv.toml', '--no-call-analysis=go', '--no-call-analysis=rust', '--no-resolve'], true],
    ]) await stage(tool, async () => {
      if (tool === 'osv' && !input.paths.some(p => /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lock|go\.mod|Cargo\.lock|requirements\.txt|poetry\.lock|uv\.lock|pom\.xml|composer\.lock|Gemfile\.lock)$/.test(p))) return { status: 'not_configured', message: 'Не найден поддерживаемый lock-файл или манифест зависимостей.' }
      if (tool === 'semgrep' && !input.paths.some(p => /\.(?:[cm]?[jt]sx?|py)$/.test(p))) return { status: 'unsupported', message: 'Локальные правила покрывают JS/TS/Python; подходящих файлов нет.' }
      const response = await run(command, { network, timeout: 120000 })
      if (response.reason) return { status: response.reason === 'timeout' ? 'timeout' : 'error', message: 'Проверка прервана по ограничению времени или объёма ответа.' }
      const json = parse(response)
      if (![0, 1].includes(response.code)) return { status: 'error', message: safeLog(response.stderr) || 'Сканер недоступен для этого проекта.' }
      const findings = normalizeFindings(tool, json)
      return { status: findings.length ? 'issues' : 'passed', findings, message: tool === 'semgrep' ? 'Проверены локальные правила JS/TS/Python; другие языки этим набором не покрыты.' : undefined, partial: Boolean(json.errors?.length), findingLimit: findings.length >= 30 }
    })
    if (securityOnly) return result
    const inspected = await stage('inspect', async () => {
      const response = await run(['node', '/opt/runner/inspect.mjs']); if (response.code !== 0) throw Error('inspect')
      result.projects = parse(response).projects; return { status: result.projects.length ? 'passed' : 'unsupported', message: result.projects.length ? undefined : 'Запуск тестов и сборки пока поддерживается для npm-проектов JS/TS.' }
    })
    if (inspected.status !== 'passed') return result
    for (const project of result.projects) {
      if (signal?.aborted) break
      if (project.error || project.manager === 'other' || project.unsupported || project.hasDependencies && !project.lock) {
        result.steps.push({ tool: 'install', label: labels.install, project: project.directory, status: 'blocked', message: project.error ?? (project.manager === 'other' ? 'Пока поддерживается npm с lock-файлом; Yarn/pnpm/Bun требуют отдельного профиля.' : project.unsupported ? 'Зависимости вне registry.npmjs.org или локальные ссылки требуют отдельного профиля.' : 'Для воспроизводимой установки необходим npm lock-файл.') }); publish(); continue
      }
      let installed = true
      if (project.hasDependencies) {
        const step = await stage('install', async () => {
          const response = await run(['node', '/opt/runner/task.mjs', project.directory, 'install'], { network: true, writable: true, timeout: 180000 })
          if (response.reason) return { status: 'timeout', message: 'Установка прервана по лимиту времени.' }
          const task = parse(response); return { status: task.code === 0 ? 'passed' : 'blocked', exitCode: task.code, output: safeLog(task.output), message: task.code === 0 ? undefined : 'Зависимости не установлены; команды проекта не запускались.' }
        }, project.directory)
        installed = step.status === 'passed'
      }
      for (const phase of ['test', 'lint', project.scripts?.includes('typecheck') ? 'typecheck' : 'tsc', 'build']) {
        const configured = phase === 'tsc' ? project.tsconfig && project.typescript : phase === 'test' ? project.testConfigured : project.scripts?.includes(phase)
        if (!configured || !installed) { result.steps.push({ tool: phase, label: labels[phase], project: project.directory, status: !installed ? 'blocked' : 'not_configured', message: !installed ? 'Сначала необходимо установить зависимости.' : 'Проверка не настроена в репозитории.' }); publish(); continue }
        await stage(phase, async () => {
          const response = await run(['node', '/opt/runner/task.mjs', project.directory, phase, project.framework ?? 'unknown'], { writable: true, timeout: 120000 })
          if (response.reason) return { status: 'timeout', message: 'Команда остановлена по лимиту времени.' }
          const task = parse(response), outcome = executionOutcome(task, labels[phase], project.directory)
          const cases = []
          for (const test of (task.cases ?? []).slice(0, 2000)) {
            const sanitized = { title: redact(String(test.title)).slice(0, 300), file: redact(String(test.file ?? '')).slice(0, 300), status: ['passed','failed','skipped'].includes(test.status) ? test.status : 'unknown', line: Number.isSafeInteger(test.line) ? test.line : null, durationMs: Number.isFinite(test.durationMs) ? test.durationMs : null, message: redact(String(test.message ?? '')).slice(0, 700) }
            const size = Buffer.byteLength(JSON.stringify(sanitized))
            if (size > caseBudget) break
            caseBudget -= size; cases.push(sanitized)
          }
          if (phase === 'test' && outcome.status === 'failed' && task.failures?.length) outcome.findings = task.failures.slice(0, 6).map(failure => ({ title: `Не прошёл тест: ${String(failure.title).slice(0, 180)}`, file: String(failure.file).replace(/^\/?work\//, ''), severity: 'medium', description: 'Тестовый инструмент сообщил о неуспешном тестовом случае. Подробности доступны в выводе команды.' }))
          return { ...outcome, exitCode: task.code, output: safeLog(task.output), outputTruncated: task.truncated, tests: phase === 'test' ? task.tests : undefined, cases: phase === 'test' ? cases : undefined, casesTruncated: task.casesTruncated || cases.length < (task.cases?.length ?? 0), message: outcome.message ?? (phase === 'test' && !task.tests ? 'Количество тестовых случаев не предоставлено в поддерживаемом формате.' : undefined) }
        }, project.directory)
      }
    }
  } catch { result.steps.push({ tool: 'runner', label: 'Исполнитель проверок', status: 'error', message: 'Не удалось подготовить среду проверок.' }) }
  finally {
    for (const name of containers) await exec('docker', ['rm', '-f', name], { timeout: 10000, maxBytes: 10000 })
    if (volumeCreated) await exec('docker', ['volume', 'rm', '-f', volume], { timeout: 10000, maxBytes: 10000 })
    if (directory.startsWith(storage + path.sep)) await rm(directory, { recursive: true, force: true })
    publish()
  }
  return result
}
