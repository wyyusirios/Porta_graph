import { getProject } from './project.service.js'
import { projectRepository } from '../repositories/project.repository.js'
import { projectAI } from './project-ai.service.js'
import { normalizeReports } from '../analysis/report-model.js'
import { validateSnapshot } from '../analysis/snapshot-validation.js'
import { HttpError } from '../http/http-error.js'
import { redact } from '../analysis/file-selection.js'
import { saveReportDocument } from '../analysis/report-document.js'
const busy = new Set()
export async function aiAction(user, projectId, question, runId, dialogId = 'legacy') {
  const { project, snapshot:liveSnapshot } = getProject(user, projectId)
  const historical=runId!==undefined && String(runId)!==String(project.runs[0]?.id)?project.reportDocuments?.find(d=>String(d.runId)===String(runId)):null
  if(runId!==undefined && String(runId)!==String(project.runs[0]?.id) && !historical?.aiContext)throw new HttpError(409,"Контекст старого отчёта не сохранён. Доступен сохранённый результат.")
  const snapshot=historical?.aiContext??liveSnapshot
  if (!snapshot?.meta || !project.repositories?.length) throw new HttpError(409, 'Сначала выполните анализ исходников.')
  if (busy.has(projectId) || ['queued','running'].includes(project.analysisJob?.status) && project.analysisJob.processId === process.pid) throw new HttpError(409, 'Дождитесь завершения текущего анализа.')
  if (question !== undefined && (typeof question !== 'string' || !question.trim() || question.length > 1000)) throw new HttpError(400, 'Введите вопрос до 1000 символов.')
  if(typeof dialogId!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(dialogId))throw new HttpError(400,'Некорректный диалог.')
  const contextRun = String(runId ?? project.runs[0]?.id ?? '')
  const history = (project.conversations??[]).filter(m=>(m.dialogId??'legacy')===dialogId && String(m.runId??project.runs[0]?.id??'')===contextRun && m.answer).slice(-4).map(m=>({question:redact(m.question).slice(0,400),answer:redact(m.answer).slice(0,800)}))
  if(question){project.assistantJob={id:crypto.randomUUID(),processId:process.pid,status:'running',question:redact(question.trim()),dialogId,runId:contextRun,time:Date.now()};projectRepository.save(project)}
  busy.add(projectId)
  try {
    const base = structuredClone(snapshot)
    base.reports = base.reports.filter(r => r.origin !== 'ai').map(r => { if (r.riskAssessment) { r.severity = r.riskAssessment.originalSeverity; delete r.riskAssessment }; delete r.aiExplanation; return r })
    delete base.aiSummary
    normalizeReports(base)
    const result = await projectAI(base, { userId: user.id, projectId, history, question: question ? redact(question.trim()) : undefined, signal: AbortSignal.timeout(100000) })
    const current = getProject(user, projectId)
    if (JSON.stringify(current.snapshot.commits) !== JSON.stringify(liveSnapshot.commits) || current.snapshot.meta.analyzedAt !== liveSnapshot.meta.analyzedAt) throw new HttpError(409, 'Исходный результат изменился; повторите запрос.')
    if (question) {
      const answer = { id: current.project.assistantJob?.id, dialogId, runId:contextRun, question: redact(question.trim()), answer: result.meta.ai.status === 'completed' ? result.aiSummary : null, ai: result.meta.ai, time: Date.now() }
      current.project.conversations = [...(current.project.conversations ?? []), answer].slice(-100)
      current.project.assistantJob={...current.project.assistantJob,status:answer.answer?'completed':'failed',finishedAt:Date.now()}
      projectRepository.save(current.project)
      return { answer }
    }
    if(historical){
      const saved=current.project.reportDocuments.find(d=>d.runId===historical.runId)
      saved.revisions.push({time:Date.now(),ai:saved.ai,aiSummary:saved.aiSummary});saved.ai=result.meta.ai;saved.aiSummary=result.aiSummary??null;if(result.meta.ai.status==="completed")saved.findings=result.reports;saved.aiContext=result;
      const oldRun=current.project.runs.find(r=>r.id===saved.runId);if(oldRun)Object.assign(oldRun,{ai:saved.ai,aiSummary:saved.aiSummary,reports:saved.findings});projectRepository.save(current.project);return current
    }
    validateSnapshot(result)
    if (result.meta.ai.status === 'completed') current.project.snapshot = result
    else {
      current.project.snapshot.meta.ai = result.meta.ai
      if (snapshot.aiSummary) current.project.snapshot.previousAI = { summary: snapshot.aiSummary, model: snapshot.meta.ai.actualModel, commit: snapshot.meta.commitSha }
      delete current.project.snapshot.aiSummary
    }
    const run = current.project.runs[0]
    if (run) Object.assign(run, { ai: result.meta.ai, aiSummary: result.aiSummary ?? null, aiRefreshedAt: Date.now(), reports: current.project.snapshot.reports, mode: result.meta.ai.status === 'completed' ? 'static+ai' : 'static' })
    if (run?.counts) run.counts.reports = current.project.snapshot.reports.length
    if(run)saveReportDocument(current.project,current.project.snapshot,run)
    projectRepository.save(current.project)
    return { project: current.project, snapshot: current.project.snapshot }
  } catch(error) {
    if(question){const current=getProject(user,projectId);current.project.assistantJob={...current.project.assistantJob,status:'failed',error:error.message,finishedAt:Date.now()};projectRepository.save(current.project)}
    throw error
  } finally { busy.delete(projectId) }
}
