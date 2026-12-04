export function reportDocument(snapshot,run) {
 return {id:`analysis-${run.id}`,runId:run.id,type:snapshot.meta?.analysisMode==='SECURITY'?'security':'project',title:`Отчёт по проекту ${snapshot.name}`,time:run.time,mode:run.mode,summary:run.summary,commits:structuredClone(run.commits??[]),coverage:structuredClone(run.coverage??{}),verification:structuredClone(run.verification??{}),findings:structuredClone(run.reports??[]),ai:structuredClone(run.ai??{}),aiSummary:run.aiSummary??null,architecture:{nodes:structuredClone(snapshot.nodes),edges:structuredClone(snapshot.edges),repositories:structuredClone(snapshot.repositories)},limitations:[...(snapshot.meta?.warnings??[])],canRetryAI:true,aiContext:{...structuredClone(snapshot),sourceFiles:(snapshot.sourceFiles??[]).slice(0,12).map(f=>({...f,code:f.code?.slice(0,2000)}))},revisions:[]}
}
export function saveReportDocument(project,snapshot,run){
 project.reportDocuments??=[]
 const prior=project.reportDocuments.find(d=>d.runId===run.id),next=reportDocument(snapshot,run)
 if(prior){next.revisions=[...(prior.revisions??[]),{time:Date.now(),ai:prior.ai,aiSummary:prior.aiSummary}];Object.assign(prior,next)}else project.reportDocuments.unshift(next)
}
