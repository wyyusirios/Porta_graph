export const categoryLabels = { database: 'Базы данных', payments: 'Платежи', auth: 'Авторизация', backend: 'Backend и API', frontend: 'Frontend', messaging: 'Очереди сообщений', library: 'Общие библиотеки', infra: 'Инфраструктура', external: 'Внешние интеграции', docs:'Документация', tooling:'Инструменты', scripts:'Скрипты', network:'Сетевые компоненты', unknown: 'Назначение не определено' }
export function categoryOf(node) {
  if(node.functionalCategory && categoryLabels[node.functionalCategory])return node.functionalCategory
  const observed = `${node.path ?? ''}/${node.packageName ?? ''}/${node.name ?? ''}`.toLowerCase()
  if (/(^|[\/_-])(auth|oauth|jwt|login|sessions?)([\/_-]|$)/.test(observed)) return 'auth'
  if (/(^|[\/_-])(payments?|billing|stripe|yookassa)([\/_-]|$)/.test(observed)) return 'payments'
  if (node.type === 'database') return 'database'
  if (node.type === 'topic') return 'messaging'
  if (node.type === 'frontend' || ['view','static'].includes(node.role)) return 'frontend'
  if (node.type === 'infra' || ['config','ci'].includes(node.role)) return 'infra'
  if (node.type === 'external') return 'external'
  if (node.type === 'library') return 'library'
  if (node.type === 'service' || ['router','controller','service','middleware','model','entrypoint'].includes(node.role)) return 'backend'
  return 'unknown'
}

export function classifyGraphNodes(snapshot,nodes) {
  return nodes.map(node=>{
    let category=categoryOf(node),basis=[]
    if(category==='unknown'){
      const observedPaths=(node.classification?.basis??[]).concat(snapshot.sourceFiles?.filter(f=>f.repo===node.id).map(f=>f.path??f.name??'')??[])
      const paths=observedPaths.join('\n').toLowerCase()
      const code=(snapshot.sourceFiles??[]).filter(f=>f.repo===node.id).map(f=>(f.code??'').slice(0,6000)).join('\n')
      if(/(^|\/)docs?(\/|$)/i.test(node.path??'') && /\.(md|rst|adoc)(\n|$)/.test(paths)){category='docs';basis=['Документационные пути и текстовые форматы']}
      else if(/(packaging|scripts|tools|utils)/i.test(node.path??'') && /\.(sh|ps1|bat|cmd)(\n|$)/.test(paths)){category='tooling';basis=['Командные скрипты в служебном каталоге']}
      else if(/(^|\/)lua(\/|$)/i.test(node.path??'') && /\.lua(\n|$)/.test(paths)){category='scripts';basis=['Lua-скрипты в дереве']}
      else if(/(?:from\s+(?:PyQt\w*|PySide\w*)|(?:import|from)\s+tkinter)|(?:from\s+['"]react['"]|<template>)/.test(code)){category='frontend';basis=['Импорты UI-фреймворка в доступных исходниках']}
      else if(/(?:from\s+(?:fastapi|flask|django)|(?:require\(['"]express['"]\)|from\s+['"](?:express|fastify)['"]))/i.test(code)){category='backend';basis=['Импорты серверного фреймворка']}
      else if(/(?:from\s+(?:aiohttp|websockets)|import\s+(?:aiohttp|websockets))/.test(code)){category='network';basis=['Наблюдаемые сетевые импорты']}
    }else basis=[...(node.classification?.basis??[]).slice(0,3),`Роль: ${node.role??node.type}`]
    return {...node,functionalCategory:category,categoryBasis:basis}
  })
}
