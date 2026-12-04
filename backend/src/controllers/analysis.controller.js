import { analysisHistoryDto, confirmationDto, projectDetailsDto } from '../dto/project.dto.js'
import { confirmNode, runAnalysis } from '../services/analysis.service.js'
import { enqueueAnalysis, getAnalysisStatus, cancelAnalysis } from '../services/analysis-jobs.service.js'
import { HttpError } from '../http/http-error.js'
import { aiAction } from '../services/ai-actions.service.js'
import { publicData } from '../dto/public-data.js'

export const analysisController = {
  cancel({user,params}) { return {status:200,body:projectDetailsDto(cancelAnalysis(user,params.projectId))} },
  async ai({ user, params, body }) { return { status: 200, body: projectDetailsDto(await aiAction(user, params.projectId, undefined, body?.runId)) } },
  async ask({ user, params, body }) { return { status: 200, body: publicData(await aiAction(user, params.projectId, body?.question ?? '', body?.runId, body?.dialogId)) } },
  status({ user, params }) { return { status: 200, body: publicData(getAnalysisStatus(user, params.projectId)) } },
  async run({ user, params, body }) {
    const mode = body?.mode ?? 'STANDARD'
    if (!['QUICK','STANDARD','SECURITY'].includes(mode)) throw new HttpError(400,'Доступны режимы QUICK и STANDARD. Глубокий аудит — в разработке.')
    if (body?.background) return { status: 202, body: projectDetailsDto(enqueueAnalysis(user, params.projectId,{mode})) }
    const details = await runAnalysis(user, params.projectId,{mode})
    return { status: 201, body: { ...analysisHistoryDto(details), ...projectDetailsDto(details) } }
  },
  confirm({ user, params, body }) {
    const details = confirmNode(user, params.projectId, body.nodeId)
    return { status: 200, body: confirmationDto(details) }
  },
}
