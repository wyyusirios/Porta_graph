import { useState } from 'react'
import { verificationSummary } from '../verificationSummary.js'
import { reportRepository } from '../reporting.js'
const statusNames = { cancelled:'Отменено', queued: 'В очереди', running: 'Выполняется', completed: 'Завершено', passed: 'Успешно', failed: 'Ошибка', issues: 'Есть замечания', unavailable: 'Недоступно', blocked: 'Нужно окружение', unsupported: 'Не поддерживается', not_configured: 'Не настроено', timeout: 'Лимит времени', error: 'Ошибка проверки', interrupted: 'Прервано перезапуском сервера' }
export function VerificationProgress({ job, verification, compactSummary = false, reportContext, reports = [] }) {
  const repositories = verification?.repositories ?? job?.repositories ?? []
  const [expanded, setExpanded] = useState(false)
  const { counts: tests, hasCounts: known, unknown, explanation, waiting, files, executedChecks } = verificationSummary(repositories, ['queued', 'running'].includes(job?.status))
  const value = key => waiting ? 'Ожидается' : unknown && !known ? 'Неизвестно' : tests[key]
  return <section className="card summary-card verification-panel" aria-label="Результаты проверок">
    <div className="split-heading"><h2>{verification ? 'Проверки репозиториев' : 'Текущий анализ'}</h2>{job && <span role="status">{statusNames[job.status] ?? job.status}</span>}</div>
    {job && <p>{job.message}</p>}
    {job?.fileProgress && <p className="small" role="status">Исходники: {job.fileProgress.filesProcessed ?? 0} / {job.fileProgress.eligibleFiles ?? job.fileProgress.filesRead ?? 0} файлов обработано{job.fileProgress.treeFilesSeen !== undefined ? `, в дереве ${job.fileProgress.treeFilesSeen}` : ''}</p>}
    <div className="verification-counts">{!compactSummary && <><span>Проверок выполнено: <b>{executedChecks}</b></span><span>Загружено файлов: <b>{files}</b></span></>}<span>Тестов: <b>{value('total')}</b>{unknown && known ? ' (известно)' : ''}</span><span>Пройдено: <b>{value('passed')}</b></span><span>Упало: <b>{value('failed')}</b></span><span>Пропущено: <b>{value('skipped')}</b></span></div>
    {explanation && <p className="small verification-explanation" role="status">{explanation}</p>}
    <div className="inline-actions"><button className="button" type="button" onClick={() => setExpanded(!expanded)}>{expanded ? 'Свернуть всё' : 'Раскрыть проверки'}</button></div>
    {repositories.map(repo => <details key={repo.repository} className="verification-repository" open={expanded}><summary><strong>{repo.repository}</strong>{reportContext && <span className="small muted">Проверок: {repo.steps.filter(s => s.tool !== 'source' && ['passed','failed','issues'].includes(s.status)).length}; проблем: {reports.filter(r => reportRepository(r,reportContext) === repo.repository).length}</span>}</summary><p className="small muted">Commit {repo.commit?.slice(0, 12)}</p><ul className="verification-steps">{(repo.steps ?? []).map((step, index) => <li key={`${step.tool}:${step.project}:${index}`}>
      <div className="split-heading"><strong>{step.label}{step.project ? `, ${step.project}` : ''}</strong><span className={`check-status check-${step.status}`}>{statusNames[step.status] ?? step.status}</span></div>
      {step.message && <p className="small">{step.message}</p>}
      {step.findings?.length > 0 && <p className="small">Замечаний в результате: {step.findings.length}{step.findingLimit ? ' (показана ограниченная выборка)' : ''}</p>}
      {step.partial && <p className="small">Часть файлов не удалось проверить.</p>}
      {step.cases?.length > 0 && <details className="test-case-details" open={expanded}><summary>Все тесты: {step.cases.length}{step.casesTruncated ? ' (список сокращён)' : ''}</summary>
        <ul className="test-case-list">{step.cases.map((test, index) => <li key={index}><div className="split-heading"><strong>{test.title}</strong><span className={`check-status check-${test.status}`}>{test.status === 'passed' ? 'Пройден' : test.status === 'failed' ? 'Упал' : test.status === 'skipped' ? 'Пропущен' : 'Неизвестно'}</span></div>{test.file && <p className="small muted">{test.file}{test.line ? `:${test.line}` : ''}</p>}{test.message && <pre>{test.message}</pre>}</li>)}</ul>
      </details>}
      {step.tool === 'test' && !step.cases?.length && <p className="small muted">{step.tests ? 'Список тестов не сохранён.' : 'Список тестов недоступен.'}</p>}
      {step.tests && <p className="small">Тестов {step.tests.total}: пройдено {step.tests.passed}, упало {step.tests.failed}, пропущено {step.tests.skipped}</p>}
      {step.durationMs !== undefined && <span className="small muted">{Math.round(step.durationMs / 1000)} с{step.exitCode !== undefined ? `, код ${step.exitCode}` : ''}</span>}
      {step.output && <details className="quiet-details"><summary>Вывод команды</summary><pre>{step.output}</pre></details>}
    </li>)}</ul></details>)}
  </section>
}
