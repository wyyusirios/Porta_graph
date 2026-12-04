import { HttpError } from '../http/http-error.js'
import { normalizeReports } from '../analysis/report-model.js'
import { securityCoverage } from '../analysis/security-coverage.js'
import { reportDocument } from '../analysis/report-document.js'
import { publicData } from './public-data.js'

export function createProjectInput(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name || name.length > 80) {
    throw new HttpError(400, 'Введите название проекта до 80 символов.')
  }
  return { name }
}

export function projectSummaryDto({ project, snapshot }) {
  return publicData({ id: project.id, name: project.name, kind: project.kind ?? 'real', repository: project.repositories?.[0] ?? null, lastAttempt: project.lastAttempt ?? null, hasAnalysis: Boolean(snapshot), analysisKind: snapshot?.kind ?? (snapshot ? 'demo' : null), repositories: project.repositories ?? [] })
}

export function analysisHistoryDto({ project, snapshot }) {
  return publicData({ runs: [...project.runs, ...(snapshot?.runs ?? [])].map(run => {
    if (!run.reports || !snapshot?.meta) return run
    const view = { ...snapshot, meta: { ...snapshot.meta, coverage: run.coverage ?? {} }, commits: run.commits ?? [], reports: structuredClone(run.reports), evidence: structuredClone(run.reports.flatMap(r => r.evidence ?? [])), stats: [] }
    normalizeReports(view)
    return { ...run, reports: view.reports }
  }) })
}

export function confirmationDto({ project }) {
  return { confirmed: project.confirmed }
}

export function projectDetailsDto(details) {
  return publicData({
    project: {
      ...projectSummaryDto(details),
      ...analysisHistoryDto(details),
      ...confirmationDto(details),
      analysisJob: details.project.analysisJob ? { ...details.project.analysisJob, status: ['running', 'queued'].includes(details.project.analysisJob.status) && details.project.analysisJob.processId !== process.pid ? 'interrupted' : details.project.analysisJob.status } : null,
      assistantJob: details.project.assistantJob ? {id:details.project.assistantJob.id,question:details.project.assistantJob.question,dialogId:details.project.assistantJob.dialogId,runId:details.project.assistantJob.runId,time:details.project.assistantJob.time,error:details.project.assistantJob.error,status:details.project.assistantJob.status==='running'&&details.project.assistantJob.processId!==process.pid?'interrupted':details.project.assistantJob.status}:null,
      conversations: details.project.conversations ?? [],
      reportDocuments: [...(details.project.reportDocuments??[]).map(d=>({...d,canRetryAI:Boolean(d.aiContext)||d.runId===details.project.runs[0]?.id})),...details.project.runs.filter(r=>!details.project.reportDocuments?.some(d=>d.runId===r.id)).map(r=>({...reportDocument({name:details.project.name,nodes:[],edges:[],repositories:[],meta:{warnings:['Архитектурный снимок старого запуска не сохранён.']}},r),canRetryAI:false}))],
    },
    snapshot: details.snapshot ? { ...normalizeReports(structuredClone(details.snapshot)), securityCoverage: details.snapshot.securityCoverage ?? securityCoverage(details.snapshot) } : null,
  })
}
