export function AnalysisMetadata({ snapshot }) {
  const meta = snapshot.meta
  if (!meta) return <p className="muted">{snapshot.kind === 'source' ? 'Сохранённый реальный анализ (старая схема метаданных).' : 'Демо: подготовленный учебный снимок.'}</p>
  const ai = meta.ai ?? { status: 'disabled' }, coverage = meta.coverage ?? {}
  const aiNames = { disabled: 'отключён: ключ не задан', unavailable: 'недоступен: статический fallback', invalid_response: 'ответ отклонён: статический fallback', completed: 'использован' }
  return <section className="analysis-metadata" aria-label="Источник и покрытие анализа">
    <div className="analysis-metadata-summary">
    <strong>Реальный анализ: {ai.status === 'completed' ? 'Статический + AI' : 'Статический'}</strong>
    <a className="text-link" href={meta.repository.url} target="_blank" rel="noreferrer">{meta.repository.fullName} ↗</a>
    <div className="analysis-metadata-facts small muted"><span>Прочитано: {coverage.filesRead} / {coverage.eligibleFiles}</span>{coverage.syntaxCheckedFiles !== undefined && <span>Синтаксис: {coverage.syntaxCheckedFiles}</span>}<span>ИИ: {ai.status === 'completed' ? 'включён' : 'не используется'}</span></div>
    </div>
    <details className="quiet-details"><summary>Детали анализа</summary>
    {snapshot.sourceDescription && <p>{snapshot.sourceDescription}</p>}
    {snapshot.fileInventory && <a className="text-link" href="#/analysis">Покрытие и результаты по всем файлам →</a>}
    <p>Ветка: {meta.branch}<br/><a className="text-link" href={`${meta.repository.url}/commit/${meta.commitSha}`} target="_blank" rel="noreferrer">commit {meta.commitSha.slice(0, 12)}</a><br/>{new Date(meta.analyzedAt).toLocaleString('ru-RU')}</p>
    <p>Прочитано {coverage.filesRead} из {coverage.eligibleFiles} подходящих файлов. В дереве: {coverage.treeTruncated ? 'не менее ' : ''}{coverage.treeFilesSeen}. AI: {coverage.filesSentToAi ?? 0} файлов. {coverage.samplingLimited || coverage.treeTruncated ? 'Покрытие частичное.' : 'Проверены только поддерживаемые текстовые файлы.'}</p>
    <a className="text-link" href="#/analysis">Проверки и покрытие →</a>
    <a className="text-link" href="#/impact">Полный отчёт и AI-разбор →</a>
    {[...new Set([...(meta.warnings ?? []), ...(snapshot.warnings ?? [])])].map((message) => <p key={message}>{message}</p>)}
    </details>
  </section>
}
