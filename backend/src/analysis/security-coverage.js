export function securityCoverage(snapshot) {
  const categories = [
    ['Секреты в исходниках','gitleaks'], ['Известные уязвимости зависимостей','osv'], ['Динамическое выполнение, shell и HTML: локальные правила JS/TS/Python','semgrep'],
    ['Проверка TLS-флага в JS/TS AST','own-tls'], ['SQL-шаблоны, URL HTTP-запроса и слабые хеши: локальный JS/TS AST','own-inputs'], ['Контроль доступа и JWT',null], ['SQL/NoSQL-инъекции',null], ['SSRF и Path Traversal',null], ['CI/CD и контейнеры: контекстный аудит',null], ['Межрепозиторные границы доверия',null], ['Prompt Injection: проверка потоков данных',null],
  ]
  return snapshot.repositories.map(repo => ({ repository: repo.displayName ?? repo.id, checks: categories.map(([category,tool]) => {
    const step = snapshot.verification?.repositories.find(r => r.repository === repo.displayName)?.steps.find(s => s.tool === tool)
    const files = snapshot.fileInventory?.filter(f => f.repository === repo.displayName && /\.[cm]?[jt]sx?$/i.test(f.path)) ?? []
    const status = !tool ? 'NOT_STARTED' : tool?.startsWith('own-') ? (!snapshot.meta?.securityRulesVersion || tool==='own-inputs' && snapshot.meta.securityRulesVersion!=='security-v2') ? 'NOT_STARTED' : files.some(f => f.status === 'checked') ? 'CHECKED' : files.length ? 'SKIPPED' : 'NOT_APPLICABLE' : !step ? 'NOT_STARTED' : ['passed','issues'].includes(step.status) ? 'CHECKED' : ['running','queued'].includes(step.status) ? 'IN_PROGRESS' : step.status === 'unsupported' ? 'NOT_APPLICABLE' : ['error','timeout','failed'].includes(step.status) ? 'FAILED' : 'SKIPPED'
    return { category, tool, status, reason: !tool ? 'Контекстный/глубокий аудит в разработке; проверка не выполнялась.' : step?.message ?? (tool === 'own-inputs' ? 'Проверены прямые передачи req.* в query/fetch и crypto.createHash с md5/sha1. Нет анализа полной трассы данных.' : tool === 'own-tls' ? 'Проверяется литерал rejectUnauthorized: false; это не полный TLS-аудит.' : 'Смотрите результаты инструмента.') }
  }) }))
}
