import { spawn } from 'node:child_process'
import { readFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
const [directory, phase, framework] = process.argv.slice(2)
const cwd = path.resolve('/work', directory)
if (cwd !== '/work' && !cwd.startsWith('/work/')) throw Error('Invalid directory')
await mkdir('/tmp/results', { recursive: true })
const commands = {
  install: ['npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--registry=https://registry.npmjs.org/', '--cache=/tmp/npm-cache']],
  lint: ['npm', ['run', 'lint', '--ignore-scripts']],
  typecheck: ['npm', ['run', 'typecheck', '--ignore-scripts']],
  tsc: ['node', ['node_modules/typescript/bin/tsc', '--noEmit', '--pretty', 'false']],
  build: ['npm', ['run', 'build', '--ignore-scripts']],
  test: framework === 'jest' ? ['npm', ['run', 'test', '--ignore-scripts', '--', '--ci', '--runInBand', '--json', '--outputFile=/tmp/results/tests.json']] : framework === 'vitest' ? ['npm', ['run', 'test', '--ignore-scripts', '--', '--run', '--reporter=json', '--outputFile=/tmp/results/tests.json']] : ['npm', ['run', 'test', '--ignore-scripts']],
}
if (!commands[phase]) throw Error('Unknown phase')
const [command, args] = commands[phase]
const started = Date.now()
let output = '', tail = '', truncated = false
let counterTail = ''
const counters = {}
const child = spawn(command, args, { cwd, env: { PATH: process.env.PATH, HOME: '/tmp', CI: 'true', NODE_ENV: 'test', npm_config_ignore_scripts: 'true', npm_config_userconfig: '/tmp/user.npmrc', npm_config_globalconfig: '/tmp/global.npmrc', NO_COLOR: '1', ...(phase === 'test' && framework === 'node' ? { NODE_OPTIONS: '--test-reporter=/opt/runner/node-reporter.mjs' } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] })
const capture = chunk => {
  const text = chunk.toString(), summaryText = counterTail + text
  for (const match of summaryText.matchAll(/^(?:# |ℹ )?(tests|pass|fail|skipped|todo)\s+(\d+)\b/gm)) counters[match[1]] = Number(match[2])
  counterTail = summaryText.slice(-250)
  tail = (tail + text).slice(-16000)
  if (text.length > 16000 - output.length) truncated = true
  output += text.slice(0, Math.max(0, 16000 - output.length))
}
child.stdout.on('data', capture); child.stderr.on('data', capture)
child.on('error', capture)
child.on('close', async code => {
  let tests = null, failures = [], cases = [], casesTruncated = false
  try {
    const json = JSON.parse(await readFile('/tmp/results/tests.json', 'utf8'))
    if (['numTotalTests', 'numPassedTests', 'numFailedTests', 'numPendingTests'].every(k => Number.isSafeInteger(json[k]) && json[k] >= 0) && json.numTotalTests === json.numPassedTests + json.numFailedTests + json.numPendingTests + (json.numTodoTests ?? 0)) {
      tests = { total: json.numTotalTests, passed: json.numPassedTests, failed: json.numFailedTests, skipped: json.numPendingTests + (json.numTodoTests ?? 0) }
      failures = (json.testResults ?? []).flatMap(suite => (suite.assertionResults ?? []).filter(t => t.status === 'failed').map(t => ({ file: path.relative('/work', suite.name ?? ''), title: String(t.fullName ?? t.title).slice(0, 200) }))).slice(0, 10)
      const assertions = (json.testResults ?? []).flatMap(suite => (suite.assertionResults ?? []).map(t => ({ title: String(t.fullName ?? t.title).slice(0, 300), file: path.relative('/work', suite.name ?? '').slice(0, 300), status: t.status === 'passed' ? 'passed' : t.status === 'failed' ? 'failed' : 'skipped', durationMs: t.duration ?? null, message: (t.failureMessages ?? []).join('\n').slice(0, 700) })))
      cases = assertions.slice(0, 2000); casesTruncated = assertions.length > cases.length
    }
  } catch {}
  if (phase === 'test' && framework === 'node') {
    try { const report = JSON.parse(await readFile('/tmp/results/node-tests.json', 'utf8')); tests = report.tests; cases = report.cases; casesTruncated = report.casesTruncated } catch {}
    const number = name => counters[name] ?? null
    const total = number('tests'), passed = number('pass'), failed = number('fail'), skipped = number('skipped'), todo = number('todo')
    if (!tests && [total, passed, failed, skipped, todo].every(n => n !== null) && total === passed + failed + skipped + todo) tests = { total, passed, failed, skipped: skipped + todo }
  }
  let caseBytes = 0
  const boundedCases = []
  for (const test of cases) { const size = Buffer.byteLength(JSON.stringify(test)); if (caseBytes + size > 250000) break; caseBytes += size; boundedCases.push(test) }
  casesTruncated ||= boundedCases.length < cases.length
  console.log(JSON.stringify({ code, durationMs: Date.now() - started, output: truncated ? output.slice(0, 6000) + '\n[...вывод сокращён...]\n' + tail.slice(-10000) : output, truncated, tests, failures, cases: boundedCases, casesTruncated }))
})
