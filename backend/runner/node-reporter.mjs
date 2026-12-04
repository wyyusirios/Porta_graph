import { writeFile } from 'node:fs/promises'
export default async function* reporter(events) {
  const cases = []
  let totalCases = 0, counts = null
  for await (const event of events) {
    const data = event.data ?? {}
    if (event.type === 'test:summary' && data.counts) counts = data.counts
    if (!['test:pass', 'test:fail'].includes(event.type) || data.details?.type === 'suite') continue
    totalCases++
    const status = data.skip || data.todo ? 'skipped' : event.type === 'test:pass' ? 'passed' : 'failed'
    if (cases.length < 2000) cases.push({ title: String(data.name ?? 'Тест').slice(0, 300), status, file: String(data.file ?? '').replace(/^\/work\//, '').slice(0, 300), line: Number.isSafeInteger(data.line) ? data.line : null, durationMs: data.details?.duration_ms ?? null, message: status === 'failed' ? String(data.details?.error?.message ?? '').slice(0, 700) : '' })
    yield `${status}: ${data.name}\n`
    if (data.details?.error?.message) yield String(data.details.error.message).slice(0, 1000) + '\n'
  }
  const tests = counts ? { total: counts.tests, passed: counts.passed, failed: counts.failed + (counts.cancelled ?? 0), skipped: counts.skipped + counts.todo } : null
  await writeFile('/tmp/results/node-tests.json', JSON.stringify({ tests, cases, casesTruncated: totalCases > cases.length }))
}
