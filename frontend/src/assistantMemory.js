import { api } from './api.js'
const stores=new Map()
export function assistantMemory(endpoint,conversations=[],job=null) {
 if(stores.has(endpoint))return stores.get(endpoint)
 let saved={};try{saved=JSON.parse(sessionStorage.getItem('assistant:'+endpoint)??'{}')}catch{}
 let state={messages:conversations,dialogId:saved.dialogId??job?.dialogId??conversations.at(-1)?.dialogId??'legacy',query:saved.query??'',mode:saved.mode??'ai',submitted:'',job:job??null,error:job?.status==='interrupted'?'Запрос прерван перезапуском сервера. Повторите вопрос.':job?.error??''}
 const listeners=new Set()
 const store={get:()=>state,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)},update:patch=>{state={...state,...patch};try{sessionStorage.setItem('assistant:'+endpoint,JSON.stringify({dialogId:state.dialogId,query:state.query,mode:state.mode}))}catch{};listeners.forEach(fn=>fn())},hydrate:project=>{
   const incoming=project.conversations??[];const messages=[...state.messages];for(const m of incoming)if(!messages.some(x=>m.id?x.id===m.id:x.time===m.time&&x.question===m.question))messages.push(m)
   store.update({messages,job:project.assistantJob??state.job,...(project.assistantJob?.error?{error:project.assistantJob.error}:{})})
 },send:async(question,runId,keepDraft=false)=>{
   if(state.job?.status==='running')return
   const dialogId=state.dialogId
   store.update({job:{status:'running',question,dialogId},error:''})
   try{const result=await api(endpoint+'/assistant',{question,dialogId,...(runId?{runId}:{})});store.update({messages:[...state.messages,{...result.answer,dialogId:result.answer.dialogId??dialogId}],job:{status:result.answer.answer?'completed':'failed',dialogId},...(!keepDraft&&state.dialogId===dialogId?{query:''}:{})})}
   catch(error){store.update({job:{status:'failed',question,dialogId},error:error.message||'Не удалось получить ответ ИИ'})}
 },newDialog:()=>store.update({dialogId:crypto.randomUUID(),query:'',mode:'ai',error:''})}
 stores.set(endpoint,store);return store
}
