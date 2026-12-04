import { createHash } from 'node:crypto'

export const reportingVersion = 'reports-v4'
export const treeRules = [
  { id: 'repository.readme', title: 'README не найден в дереве', pattern: /(^|\/)readme(?:\.|$)/i, patterns: ['**/README*'], recommendation: 'Добавьте README с назначением проекта, командами установки, запуска и проверки. Убедитесь, что команды работают в чистом окружении.' },
  { id: 'repository.tests', title: 'Тестовые файлы не найдены в дереве', pattern: /(^|\/)(?:tests?|__tests__)(\/|\.)|[._](?:test|spec)\./i, patterns: ['**/test/**', '**/tests/**', '**/__tests__/**', '**/*.test.*', '**/*.spec.*'], recommendation: 'Проверьте, где хранятся тесты и как они запускаются. Если они находятся в другом репозитории или используют другие имена, опишите это в README. Если тестов нет, добавьте проверку основного сценария и команду её запуска.' },
  { id: 'repository.ci', title: 'GitHub Actions workflow не найден', pattern: /^\.github\/workflows\//, patterns: ['.github/workflows/**'], recommendation: 'Если CI нужен проекту, добавьте workflow с установкой зависимостей и запуском документированной команды проверки. Если используется другой CI, укажите его в README.' },
]
export function repositoryForNode(snapshot, id) {
  return snapshot.repositories.find(r => id === (r.entryNode ?? r.id) || id?.startsWith((r.entryNode ?? r.id) + '-'))
}
export function normalizeReports(snapshot) {
  if (!snapshot?.meta || !snapshot.reports) return snapshot
  const unique = new Map()
  for (const report of snapshot.reports) {
    const repo = repositoryForNode(snapshot, report.node ?? report.affected?.[0])
    report.repository ??= repo?.displayName ?? repo?.id
    report.commit ??= snapshot.commits?.find(c => c.repository === report.repository)?.commit ?? snapshot.meta.commitSha
    const treeRule = treeRules.find(rule => rule.id === report.ruleId || report.title === rule.title)
    if (treeRule) {
      const root = repo?.entryNode ?? repo?.id ?? report.node
      const proofId = `tree-${root}-${treeRule.id.replaceAll('.', '-')}`
      let proof = snapshot.evidence.find(e => e.id === proofId)
      const complete = snapshot.meta.coverage?.treeTruncated === false
      if (!proof) { proof = { id: proofId, origin: 'repository_tree', scope: 'repository', repository: report.repository, componentIds: [root], file: null, line: null, code: `Область: дерево ${report.repository}. Шаблоны: ${treeRule.patterns.join(', ')}. Полнота дерева: ${complete ? 'полное' : 'не подтверждена'}. Совпадений по этим шаблонам не найдено.`, patterns: treeRule.patterns, treeComplete: complete, url: `${repo?.url ?? snapshot.meta.repository?.url}/tree/${report.commit}` }; snapshot.evidence.push(proof) }
      Object.assign(report, { ruleId: treeRule.id, scope: 'repository', node: root, affected: [root], severity: 'advice', location: `Дерево репозитория ${report.repository}`, evidence: [proof], findingType: 'maintainability', status: 'NEEDS_CONTEXT', description: `В доступном ${complete ? 'полном' : 'неполном'} дереве не обнаружены пути по шаблонам ${treeRule.patterns.join(', ')}. Это наблюдение о структуре, а не доказательство отсутствия тестирования или уязвимости.`, impact: 'Процесс запуска и проверки проекта может быть неочевиден новому участнику.', recommendation: treeRule.recommendation, conclusion: 'Уточните организацию разработки; наличие другого способа тестирования или CI исключает необходимость добавлять дублирующий процесс.', limitations: ['Проверяется только наличие путей по указанным шаблонам. Содержимое внешних репозиториев и иных CI-систем не проверялось.'] })
    }
    report.scope ??= report.evidence?.some(e => e.line > 0) ? 'line' : 'repository'
    report.ruleId ??= report.rule ?? ({'Запись HTML напрямую':'js-html-injection'})[report.title] ?? `${report.origin ?? 'static'}:${report.title}`
    report.findingType ??= ['semgrep','gitleaks','security'].includes(report.origin) ? 'potential_vulnerability' : report.origin === 'osv' ? 'dependency' : report.origin === 'ai' ? 'recommendation' : 'code_quality'
    report.cwe ??= ({'js-html-injection':'CWE-79','js-shell-execution':'CWE-78','python-shell':'CWE-78','js-eval':'CWE-95','tls.reject-unauthorized':'CWE-295'})[report.ruleId]
    report.status ??= report.origin === 'ai' || report.verification === 'needs_review' ? 'POTENTIAL' : 'UNDER_REVIEW'
    report.confidence ??= report.origin === 'ai' ? 'requires_validation' : 'observed_tool_result'
    report.sources = [...new Set([...(report.sources ?? []), report.origin ?? 'static', ...(report.riskAssessment ? ['ai'] : [])])]
    report.limitations ??= ['Вывод ограничен указанным инструментом и доступными файлами; эксплуатация не подтверждена.']
    report.fingerprint = createHash('sha256').update(JSON.stringify([report.repository, report.commit, report.ruleId, report.scope, (report.evidence ?? []).map(e => [e.file, e.line, e.file ? null : e.id]).sort()])).digest('hex')
    const prior = unique.get(report.fingerprint)
    if (!prior) unique.set(report.fingerprint, report)
    else { prior.sources = [...new Set([...prior.sources, ...report.sources])]; prior.evidence = [...new Map([...prior.evidence,...report.evidence].map(e => [e.id,e])).values()] }
  }
  snapshot.reports = [...unique.values()]
  for (const stat of snapshot.stats ?? []) if (stat.metric === 'reports') { stat.value = snapshot.reports.length; stat.segments = [[stat.value, 'уникальных замечаний', 'ember']] }
  return snapshot
}
