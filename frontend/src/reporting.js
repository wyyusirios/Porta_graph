export const findingTypes = { potential_vulnerability: 'Потенциальная уязвимость', vulnerability: 'Уязвимость', architecture: 'Архитектура', code_quality: 'Качество кода', configuration: 'Конфигурация', dependency: 'Зависимости', maintainability: 'Сопровождаемость', recommendation: 'Рекомендация', information: 'Информация' }
export const findingStatuses = { POTENTIAL: 'Требует проверки', UNDER_REVIEW: 'На проверке', CONFIRMED: 'Подтверждено', REJECTED: 'Отклонено', NEEDS_CONTEXT: 'Нужен контекст', FIXED: 'Исправлено', ACCEPTED_RISK: 'Риск принят' }
export function analysisAILabel(run, fallback) {
  const status=run?.ai?.status ?? fallback?.status
  if(status==='completed' || !status && run?.mode==='static+ai')return 'Получен'
  if(status==='disabled')return 'Не запускался'
  if(['unavailable','error','failed','timeout','invalid_response'].includes(status))return 'Не получен'
  return 'Нет данных'
}
export function reportRepository(report, snapshot) {
  if (report.repository) return report.repository
  return snapshot.repositories?.find(r => [report.node,...(report.affected ?? [])].some(id => id === (r.entryNode ?? r.id) || id?.startsWith((r.entryNode ?? r.id) + '-')))?.displayName ?? 'Не определён'
}
export function deterministicSummary(snapshot, reports = snapshot.reports ?? [], coverage = snapshot.meta?.coverage) {
  const critical = reports.filter(r => ['critical','high'].includes(r.severity)).length
  return `Изучено репозиториев: ${snapshot.repositories?.length ?? 0}; прочитано файлов: ${coverage?.filesRead ?? 'нет данных'}. Уникальных замечаний: ${reports.length}${critical ? `, высокого и критического приоритета: ${critical}` : ''}. ${reports.length ? 'Откройте находки и проверьте доказательства; начните с самого высокого приоритета.' : 'В рамках выполненных проверок дополнительных замечаний не обнаружено.'} ${coverage?.treeTruncated || coverage?.samplingLimited ? 'Покрытие ограничено; причины пропусков приведены ниже.' : 'Результат ограничен поддерживаемыми форматами и выполненными проверками.'}`
}
export const isSecurityFinding = r => ['potential_vulnerability','vulnerability'].includes(r.findingType) || Boolean(r.cwe) || ['gitleaks','osv','security'].includes(r.origin) || (!['code_quality','maintainability','recommendation','information','architecture'].includes(r.findingType) && (r.origin==='semgrep' || /HTML|TLS|выполнение кода/.test(r.title)))

// Reconcile legacy saved AI explanations without changing stored findings or
// merging different rules merely because they happen to cite the same file.
export function unifiedReports(reports=[]) {
  const result=reports.filter(r=>r.origin!=='ai').map(r=>({...r,aliases:[...(r.aliases??[])]}))
  const proof=e=>e.file?`${e.file}:${e.line??''}`:e.id
  for(const ai of reports.filter(r=>r.origin==='ai')){
    const reference=ai.relatedReportId??ai.sourceReportId
    const title=ai.title?.trim().toLowerCase().replace(/\s+/g,' ')
    const existing=result.find(r=>(!ai.repository||!r.repository||ai.repository===r.repository)&&(!ai.commit||!r.commit||ai.commit===r.commit)&&
      (reference?r.id===reference:(!ai.ruleId||!r.ruleId||ai.ruleId===r.ruleId||ai.ruleId.startsWith('ai:'))&&(r.title?.trim().toLowerCase().replace(/\s+/g,' ')===title || ai.ruleId&&ai.ruleId===r.ruleId || r.ruleId==='repository.tests'&&/^(уточнить (или добавить )?тесты|добавить тесты)$/.test(title??''))&&ai.evidence?.length>0&&ai.evidence.every(e=>r.evidence?.some(p=>proof(e)&&proof(e)===proof(p)))))
    if(existing){existing.aiExplanation={...existing.aiExplanation,description:ai.description,impact:ai.impact,recommendation:ai.recommendation,conclusion:ai.conclusion};existing.aliases.push(ai.id);existing.sources=[...new Set([...(existing.sources??[existing.origin]),'ai'])]}
    else result.push({...ai})
  }
  return result
}
