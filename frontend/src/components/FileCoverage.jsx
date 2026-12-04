import { useEffect, useMemo, useRef, useState } from 'react'

const labels = { checked: 'Синтаксис проверен', read_only: 'Прочитан без проверки синтаксиса', excluded: 'Исключён', unsupported: 'Формат не поддерживается', limited: 'Пропущен по лимиту', error: 'Ошибка обработки', read: 'Прочитан', pending: 'Ожидает обработки' }
const reasons = { link: 'Ссылка или подмодуль', generated: 'Зависимости или сгенерированный файл', sensitive_or_lockfile: 'Чувствительный файл или lock-файл (проверяется отдельным сканером)', binary: 'Бинарный файл', format: 'Неизвестный формат', file_size: 'Размер файла превышает лимит', total_size: 'Превышен суммарный объём', file_count: 'Превышено число файлов', encoding: 'Неподдерживаемая кодировка', download: 'Ошибка загрузки или проверки SHA', upstream_limit: 'Лимит внешнего сервиса', parser: 'Парсер не смог обработать файл', syntax_not_supported: 'Синтаксическая проверка доступна для JS/TS/JSON' }
export function FileCoverage({ snapshot }) {
  const [query, setQuery] = useState(''), [status, setStatus] = useState(''), [page, setPage] = useState(0)
  const files = snapshot.fileInventory ?? [], coverage = snapshot.meta?.coverage ?? {}
  const tableRef = useRef(null)
  const matches = useMemo(() => {
    const search = query.trim().toLowerCase().replaceAll('\\','/')
    return files.filter(file => (!status || file.status === status) && `${file.repository}/${file.path}`.toLowerCase().replaceAll('\\','/').includes(search))
  }, [files, query, status])
  useEffect(() => { if(tableRef.current) tableRef.current.scrollTop = 0 }, [query,status,page])
  if (!files.length && !coverage.treeFilesSeen) return null
  const total = files.length || coverage.treeFilesSeen || 0
  const palette = { checked: '#38bdf8', read_only: '#8a8a8a', excluded: '#505050', unsupported: '#a78bfa', limited: '#fbbf24', error: '#f87171', read: '#b4b4b4', pending: '#3a3a3a' }
  const counts = files.length ? Object.fromEntries(Object.keys(palette).map(status => [status,files.filter(f => f.status === status).length])) : { checked: coverage.syntaxCheckedFiles ?? 0, read_only: coverage.readOnlyFiles ?? 0, excluded: coverage.excludedFiles ?? 0, unsupported: coverage.unsupportedFiles ?? 0, limited: coverage.limitedFiles ?? 0, error: coverage.errorFiles ?? 0 }
  counts.pending = (counts.pending ?? 0) + Math.max(0,total - Object.values(counts).reduce((a,b) => a+b,0))
  const currentPage = Math.min(page, Math.max(0, Math.ceil(matches.length / 50) - 1))
  return <section className="card summary-card" aria-label="Покрытие исходников"><h2>Покрытие исходников</h2>
    <div className="coverage-bar" aria-label="Распределение файлов по статусам">{Object.entries(counts).filter(([,n])=>n>0).map(([status,n])=><span key={status} title={`${labels[status]}: ${n}`} style={{flex:n,background:palette[status]}} />)}</div>
    <div className="coverage-legend">{Object.entries(counts).filter(([,n])=>n>0).map(([status,n])=><span key={status}><i style={{background:palette[status]}} />{labels[status]}: {n}</span>)}</div>
    {!files.length && <p className="small muted">Для этого исторического запуска сохранена сводка; список файлов не сохранён.</p>}
    <details className="file-coverage-details"><summary>Все файлы: {files.length}</summary>
      <div className="page-tools"><label className="field">Файл<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0) }} placeholder="Название или путь" /></label><label className="field">Статус<select value={status} onChange={event => { setStatus(event.target.value); setPage(0) }}><option value="">Все статусы</option>{Object.entries(labels).map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select></label></div>
      <div className="file-coverage-table" ref={tableRef}><table><thead><tr><th>Файл</th><th>Результат</th><th>Причина</th></tr></thead><tbody>{matches.slice(currentPage * 50, currentPage * 50 + 50).map(file => <tr key={`${file.repository}:${file.path}`}><th scope="row"><a className="text-link" href={`https://github.com/${file.repository}/blob/${file.commit}/${file.path.split('/').map(encodeURIComponent).join('/')}`} target="_blank" rel="noreferrer">{file.repository}/{file.path} ↗</a></th><td>{labels[file.status] ?? file.status}</td><td>{reasons[file.reason] ?? ''}</td></tr>)}</tbody></table></div>
      {!matches.length && <p>Файлы не найдены.</p>}
      <div className="inline-actions"><button className="button" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Назад</button><span className="small">{matches.length ? currentPage * 50 + 1 : 0}–{Math.min(matches.length, currentPage * 50 + 50)} из {matches.length}</span><button className="button" disabled={(currentPage + 1) * 50 >= matches.length} onClick={() => setPage(currentPage + 1)}>Далее</button></div>
    </details>
    {(coverage.treeTruncated || coverage.limitedFiles > 0 || coverage.errorFiles > 0) && <p className="small">Покрытие неполное: проверьте причины пропусков. Анализ не подтверждает отсутствие ошибок в пропущенных файлах.</p>}
  </section>
}
