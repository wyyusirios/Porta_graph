import { AiText } from './AiText.jsx'
import { useWorkspaceData } from '../workspaceData.js'
export function AiAnalysis({ai,summary,pending=false,reportsHref,analysisHref,runId,canRetry=true}) {
 const {retryAI,aiPending}=useWorkspaceData()
 if(!ai&&!summary)return null
 return <section className="panel-section" aria-label="AI-разбор результатов"><h2>{pending?'Формирование отчёта…':ai?.status==='completed'?'Отчёт готов':'Без ИИ-расшифровки'}</h2><AiText text={ai?.status==='completed'?summary??'Пояснения сохранены в находках.':pending?'Ожидаем результат.':'Не удалось получить ответ ИИ. Результаты программных проверок сохранены.'} />{reportsHref&&<a href={reportsHref}>Открыть отчёт →</a>}{analysisHref&&<a href={analysisHref}>Результаты проверок →</a>}{retryAI&&canRetry&&(runId!==undefined||!analysisHref?.includes('/analysis/')&&!reportsHref?.includes('/run/'))&&<button className="button" disabled={aiPending} onClick={()=>retryAI(runId)}>{aiPending?'Формирование отчёта…':'Повторить'}</button>}</section>
}
