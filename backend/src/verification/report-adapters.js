import path from 'node:path'
import { createHash } from 'node:crypto'
import { limits } from '../config/analysis.config.js'
import { redact } from '../analysis/file-selection.js'

const clean = value => redact(String(value ?? '')).replace(/\x1b\[[0-9;]*m/g, '').slice(0, 2000)
export function normalizeFindings(tool, json) {
  if (tool === 'semgrep') return (json.results ?? []).slice(0, 30).map(item => ({ title: clean(item.extra?.message || item.check_id), file: clean(item.path), line: item.start?.line, severity: 'medium', rule: clean(item.check_id), description: 'Совпадение с правилом Semgrep. Требуется проверка контекста; это не подтверждение эксплуатации.' }))
  if (tool === 'gitleaks') return (Array.isArray(json) ? json : []).slice(0, 30).map(item => ({ title: 'Возможный секрет в исходниках', file: clean(item.File), line: item.StartLine, severity: 'high', rule: clean(item.RuleID), description: 'Gitleaks обнаружил потенциальный секрет. Значение скрыто. Проверьте находку и при подтверждении отзовите ключ.' }))
  if (tool === 'osv') return (json.results ?? []).flatMap(result => (result.packages ?? []).flatMap(pkg => (pkg.vulnerabilities ?? []).map(vuln => {
    const severity = String(vuln.database_specific?.severity ?? '').toLowerCase()
    return { title: clean(`${vuln.id}: ${pkg.package?.name} ${pkg.package?.version ?? ''}`), file: clean(result.source?.path), severity: ['critical', 'high', 'medium'].includes(severity) ? severity : 'medium', rule: clean(vuln.id), description: clean(vuln.summary || 'Версия зависимости указана в базе известных уязвимостей. Проверьте применимость и исправленную версию.'), advisory: /^https:\/\//.test(vuln.references?.[0]?.url ?? '') ? vuln.references[0].url : null }
  }))).slice(0, 30)
  return []
}
export function attachVerification(snapshot, verification) {
  snapshot.verification = verification
  for (const repo of verification.repositories) {
    const root = snapshot.nodes.find(node => node.role === 'root' && node.name === repo.repository) ?? snapshot.nodes.find(node => node.id === snapshot.repositories.find(r => r.displayName === repo.repository || r.id === String(repo.repositoryId))?.entryNode)
    if (repo.pythonAnalysis && snapshot.fileInventory && root) {
      const analysis = repo.pythonAnalysis
      const checked = new Set(analysis.files)
      const records = snapshot.fileInventory.filter(file => file.repository === repo.repository)
      const paths = new Set(records.filter(f => ['read_only','checked'].includes(f.status)).map(f => f.path))
      const component = file => snapshot.nodes.filter(n => n.id === root.id || n.id.startsWith(root.id + '-') && n.path && file.startsWith(n.path + '/')).sort((a,b) => (b.path?.length ?? 0) - (a.path?.length ?? 0))[0] ?? root
      for (const file of records) if (checked.has(file.path) && file.status === 'read_only') {
        file.status = 'checked'; file.parser = `Python ${analysis.python}`; delete file.reason
        snapshot.checkedFiles++
      }
      for (const item of analysis.imports) {
        if (!paths.has(item.file)) continue
        let base = item.level ? path.posix.dirname(item.file) : ''
        for (let level = 1; level < item.level; level++) base = path.posix.dirname(base)
        const target = path.posix.join(base, item.module.replaceAll('.', '/'))
        const resolved = [target + '.py', path.posix.join(target, '__init__.py')].find(file => paths.has(file))
        if (!resolved) continue
        const from = component(item.file).id, to = component(resolved).id
        const source = snapshot.sourceFiles.find(file => file.name === item.file && (file.repo === root.id || file.repo.startsWith(root.id + '-')))
        const destination = snapshot.sourceFiles.find(file => file.name === resolved && (file.repo === root.id || file.repo.startsWith(root.id + '-')))
        if (source && destination && !source.dependencies.includes(destination.id)) source.dependencies.push(destination.id)
        if (snapshot.fileLinks.length < 20000) snapshot.fileLinks.push({ repositoryId: repo.repositoryId, from: item.file, to: resolved, line: item.line, language: 'python' })
        snapshot.meta.graphCoverage.observedImports++
        if (from === to || snapshot.edges.some(e => e.from === from && e.to === to)) continue
        if (snapshot.edges.length >= limits.edges) { snapshot.meta.graphCoverage.omittedEdges++; continue }
        const hash = createHash('sha256').update(`${repo.repository}:${item.file}:${item.line}:${resolved}`).digest('hex').slice(0, 12)
        const evidence = { id: `py-ev-${hash}`, file: item.file, line: item.line, code: `import ${'.'.repeat(item.level)}${item.module}`, componentIds: [from], url: `https://github.com/${repo.repository}/blob/${repo.commit}/${item.file.split('/').map(encodeURIComponent).join('/')}#L${item.line}` }
        snapshot.evidence.push(evidence)
        snapshot.edges.push({ id: `py-e-${hash}`, from, to, type: 'shared', relationKind: 'import', confidence: 0.8, evidence, evidenceUrl: evidence.url })
      }
      repo.pythonAnalysis = { python: analysis.python, filesChecked: analysis.files.length, partial: analysis.partial }
      const repositoryRow = snapshot.repositories.find(r => r.entryNode === root.id)
      if (repositoryRow) repositoryRow.description = `Изучено ${records.filter(f => ['checked','read_only'].includes(f.status)).length} файлов; синтаксис проверен в ${records.filter(f => f.status === 'checked').length}. Commit ${repo.commit?.slice(0,12)}.`
    }
    for (const step of repo.steps) for (const finding of step.findings ?? []) {
      if (snapshot.reports.length >= 400) break
      const file = (finding.file ?? '').replace(/^\/?work\//, '')
      const node = snapshot.nodes.filter(n => n.id === root?.id || root && n.id.startsWith(root.id + '-') && n.path && file.startsWith(n.path + '/')).sort((a,b) => (b.path?.length ?? 0) - (a.path?.length ?? 0))[0] ?? root
      if (!node) continue
      const id = `check-${repo.repositoryId}-${snapshot.reports.length}`
      const evidence = { id: `ev-${id}`, file: file || '.', line: finding.line ?? null, code: clean(`${step.label}: ${finding.rule ?? finding.title}`), componentIds: [node.id], origin: 'verification' }
      snapshot.evidence.push(evidence)
      snapshot.reports.push({ id, node: node.id, affected: [node.id], severity: finding.severity ?? 'medium', title: clean(finding.title), description: clean(finding.description), location: `${repo.repository}/${file}${finding.line ? `:${finding.line}` : ''}`, impact: 'Требуется оценка влияния на проект.', recommendation: finding.advisory ? `Сведения об уязвимости: ${finding.advisory}` : 'Проверьте указанный файл и результат проверки.', conclusion: 'Замечание автоматической проверки; требуется оценка разработчиком.', origin: step.tool, category: step.label, verification: 'needs_review', runId: verification.id, evidence: [evidence] })
      const report = snapshot.reports.at(-1)
      report.ruleId = finding.rule ?? `${step.tool}:${finding.title}`
      report.scope = finding.line > 0 ? 'line' : file ? 'file' : 'repository'
      const inventory = snapshot.fileInventory?.filter(f => f.repository === repo.repository)
      report.status = inventory?.length && file && (!inventory.some(f => f.path === file) || file.split('/').includes('..')) ? 'NEEDS_CONTEXT' : 'POTENTIAL'
      report.limitations = ['Сканер выявляет совпадения правил. Достижимость, влияние и защитные механизмы требуют проверки.']
      const advice = {
        gitleaks: ['Утечка действующего секрета может дать доступ к внешней системе.', 'Проверьте, действителен ли найденный секрет, не публикуя его. Если действителен — отзовите его, замените через переменные окружения и проверьте историю использования ключа.'],
        semgrep: ['Если недоверенный ввод достигает указанного вызова, возможно нарушение границы доверия.', 'Проследите аргументы указанного вызова до источника данных и проверьте очистку, ограничения и права. Замените опасную операцию безопасным API и добавьте отрицательный тест с недоверенным вводом.'],
        osv: ['Указанная версия зависимости сопоставлена с известным advisory; применимость зависит от использования.', 'Откройте advisory, определите затронутый диапазон версий, обновите зависимость и lock-файл до исправленной версии. Повторите OSV и тесты проекта.'],
        test: ['Тестовый сценарий не завершился успешно; это не доказывает уязвимость.', 'Откройте вывод и имя упавшего теста в «Анализе». Воспроизведите его с документированными зависимостями и исправьте проверяемое поведение либо настройку окружения.'],
        build: ['Артефакт сборки не получен.', 'Откройте вывод команды сборки в «Анализе», проверьте требуемые версии инструментов и переменные окружения. Исправьте первую ошибку и повторите ту же команду.'],
      }[step.tool]
      if (advice) { report.impact = advice[0]; report.recommendation = advice[1] + (finding.advisory ? ` Источник: ${finding.advisory}` : '') }
    }
  }
  if (snapshot.fileInventory) {
    snapshot.meta.coverage.syntaxCheckedFiles = snapshot.checkedFiles
    snapshot.meta.coverage.readOnlyFiles = snapshot.fileInventory.filter(file => file.status === 'read_only').length
    snapshot.meta.coverage.pythonCheckedFiles = snapshot.fileInventory.filter(file => file.status === 'checked' && file.parser?.startsWith('Python')).length
    snapshot.meta.graphCoverage.retainedFileLinks = snapshot.fileLinks.length
    for (const stat of snapshot.stats.filter(s => s.label === 'проверенные файлы')) { stat.value = snapshot.checkedFiles; stat.unit = snapshot.meta.coverage.pythonCheckedFiles ? 'JS / TS / JSON / Python' : 'JS / TS / JSON'; stat.segments = [[snapshot.checkedFiles, 'проверено', 'service']] }
    snapshot.centralComponents = snapshot.nodes.map(node => [node.id, snapshot.edges.filter(edge => edge.to === node.id).length]).sort((a,b) => b[1] - a[1]).slice(0,4)
  }
  for (const stat of snapshot.stats.filter(s => s.metric === 'reports')) { stat.value = snapshot.reports.length; stat.segments = [[snapshot.reports.length, 'требует проверки', 'ember']] }
  return snapshot
}
export function executionFinding(step, directory) {
  return { title: `${step.label}: проверка завершилась с ошибкой`, file: directory === '.' ? '' : directory, severity: 'medium', description: 'Команда проверки завершилась с ненулевым кодом. Это ошибка выполнения или тестов, а не автоматически подтверждённая уязвимость.' }
}
export function executionOutcome(task, label, directory) {
  if (task.code === 0) return { status: 'passed', findings: [] }
  const environment = /\b(?:EAI_AGAIN|ENOTFOUND|ECONNREFUSED)\b|MongoBinaryDownload|(?:missing|required).{0,30}(?:environment variable|DATABASE_URL|MONGO_URI)/i.test(task.output ?? '')
  return environment ? { status: 'blocked', message: 'Команда завершилась неуспешно; в выводе есть ошибка доступа к внешнему сервису или окружению. Это не подтверждённая ошибка исходного кода.', findings: [{ title: `${label}: требуется окружение`, file: directory === '.' ? '' : directory, severity: 'advice', description: 'Проверке требуется внешнее окружение или сеть. Изолированное выполнение не предоставляет внешние сервисы автоматически.' }] } : { status: 'failed', findings: [executionFinding({ label }, directory)] }
}
