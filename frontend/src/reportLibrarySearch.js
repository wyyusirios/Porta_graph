import { findingTypes, findingStatuses } from './reporting.js'

const priorities = { critical: ['Критический риск',4], high: ['Высокий риск',3], medium: ['Средний риск',2], advice: ['Рекомендация',1] }
const normalize = value => String(value ?? '').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\b0+(\d)/g,'$1').replace(/\s+/g,' ').trim()
function text(value) {
  if (value == null) return ''
  if (typeof value !== 'object') return String(value)
  return Object.values(value).map(text).join(' ')
}
export function documentPriority(doc) {
  const findings = doc.findings ?? []
  const rank = Math.max(0,...findings.map(f=>priorities[f.severity]?.[1] ?? 0))
  return { rank, label:Object.values(priorities).find(p=>p[1]===rank)?.[0] ?? (findings.length?'Приоритет не указан':'Без замечаний') }
}
export function indexReportDocuments(docs) {
  return docs.map((doc,index)=>{
    const parsed = doc.time == null ? NaN : new Date(doc.time).getTime()
    const time = Number.isFinite(parsed) ? parsed : null
    const date = time === null ? null : new Date(time)
    const dates = date ? [date.toLocaleString('ru-RU'),date.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}),`${date.getDate()}.${date.getMonth()+1}.${date.getFullYear()}`,`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`] : ['Дата не сохранена']
    const priority = documentPriority(doc)
    // Index public document contents, never private AI context, revisions or provider diagnostics.
    const content = [doc.title,doc.runId,...dates,doc.type==='security'?'Аудит безопасности':'Анализ проекта',doc.ai?.status==='completed'?'Отчёт готов с ИИ':'Без ИИ-расшифровки',priority.label,doc.summary,doc.aiSummary,text(doc.commits),text(doc.architecture),text(doc.verification),text(doc.findings),text(doc.limitations),...(doc.findings??[]).flatMap(f=>[priorities[f.severity]?.[0],findingTypes[f.findingType],findingStatuses[f.status]])]
    return { doc,index,time,priority,search:normalize(content.join(' ')) }
  })
}
export function searchReportDocuments(index,query='',sort='newest') {
  const words = normalize(query).split(' ').filter(Boolean)
  return index.filter(row=>words.every(word=>row.search.includes(word))).sort((a,b)=>{
    if(sort==='severity' && a.priority.rank!==b.priority.rank)return b.priority.rank-a.priority.rank
    if(a.time===null || b.time===null)return a.time===b.time?a.index-b.index:a.time===null?1:-1
    return (sort==='oldest'?a.time-b.time:b.time-a.time)||a.index-b.index
  }).map(row=>row.doc)
}
