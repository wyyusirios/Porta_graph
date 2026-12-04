export const sectionFor = page => ['repositories','analysis'].includes(page) ? 'repositories' : ['map','source','code'].includes(page) ? 'map' : ['assistant','impact','docs'].includes(page) ? 'assistant' : page
export const subsections = {
  repositories: [['repositories','Все репозитории'],['analysis','Анализ']],
  map: [['map','Карта системы'],['source','Исходный код'],['code','Связи файлов']],
  assistant: [['assistant','Ассистент'],['impact','Отчёты'],['docs','Документация']],
}
