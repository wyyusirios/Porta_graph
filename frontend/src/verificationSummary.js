export function verificationSummary(repositories, running = false) {
  const steps = repositories.flatMap(repo => repo.steps ?? [])
  const testSteps = steps.filter(s => s.tool === 'test')
  const known = testSteps.filter(s => s.tests)
  const executed = testSteps.filter(s => s.tests || s.exitCode !== undefined || ['passed', 'failed'].includes(s.status))
  const counts = known.reduce((sum, s) => ({ total: sum.total + s.tests.total, passed: sum.passed + s.tests.passed, failed: sum.failed + s.tests.failed, skipped: sum.skipped + s.tests.skipped }), { total: 0, passed: 0, failed: 0, skipped: 0 })
  const unknown = executed.length > known.length
  const hasCounts = known.length > 0
  let explanation = ''
  if (!hasCounts && running) explanation = 'Тесты выполняются.'
  else if (!executed.length) explanation = 'Тесты не запускались. Причины — в проверках ниже.'
  else if (unknown) explanation = 'Тесты запускались, но полные результаты недоступны.'
  return { counts, hasCounts, unknown, explanation, waiting: running && !hasCounts, files: steps.filter(s => s.tool === 'source').reduce((n,s) => n + (s.files ?? 0), 0), executedChecks: steps.filter(s => !['source','inspect','install','runner'].includes(s.tool) && (['passed','failed','issues'].includes(s.status) || s.exitCode !== undefined)).length }
}
