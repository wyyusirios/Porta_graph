import {componentName} from './graph/normalizeGraph.js'
export function explanationContext(snapshot,id,runId) {
  const document=runId?snapshot.reportDocuments?.find(d=>String(d.runId)===String(runId)):null
  const report=(runId?document?.findings:snapshot.reports)?.find(r=>r.id===id)
  const nodes=runId?document?.architecture?.nodes:snapshot.nodes
  const component=nodes?.find(n=>n.id===id)
  if(!report&&!component)return null
  const components=report?(report.affected??[report.node]).map(id=>nodes?.find(n=>n.id===id)).filter(Boolean):[component]
  const names=components.map(n=>componentName(n)).join(', ')
  const title=report?.title??componentName(component)
  const evidence=report?.evidence?.map(e=>[e.file,e.line,e.code].filter(Boolean).join(': ')).join('\n')
  const question=[
    report?'Объясни простыми словами, откуда взялось это замечание и как оно связано с компонентом. Раздели факты и предположения, объясни последствия, как проверить применимость и исправить. Если данных недостаточно, скажи об этом.':'Объясни назначение выбранного компонента, откуда взялись его связи с другими частями проекта и что подтверждено кодом. Не придумывай проблемы. Если данных недостаточно, скажи об этом.',
    `Компонент: ${(names||title).slice(0,200)}`,
    report?`Замечание: ${title.slice(0,180)}`:'',
    report?.repository?`Репозиторий: ${report.repository.slice(0,100)}`:'',
    report?.origin?`Источник проверки: ${report.origin}`:'',
    evidence?`Доказательство: ${evidence.slice(0,250)}`:'',
  ].filter(Boolean).join('\n').slice(0,1000)
  return {key:`${id}:${runId??'latest'}`,title,components:names||title,question,runId:runId||undefined}
}
