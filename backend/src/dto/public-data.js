// Public API never exposes provider diagnostics. Full data remains in server stores.
export function publicData(value,key='') {
 if(typeof value==='string' && ['reason','message'].includes(key) && /NVIDIA|nvapi-|HTTP|PERMISSION|ECONN|gpt-oss|API[- ]/i.test(value))return 'Не удалось выполнить запрос. Повторите позже.'
 if(value===null||typeof value!=='object')return value
 if(key==='ai')return {status:value.status,limitations:value.limitations??[],reason:['completed','disabled'].includes(value.status)?undefined:'Не удалось получить ответ ИИ'}
 if(Array.isArray(value))return value.map(v=>publicData(v))
 const result={};for(const [k,v]of Object.entries(value)){
  if(/^(aiContext|provider|model|actualModel|requestedModel|usage|requestUsage|estimatedInputTokens|attempts|durationMs|processId|responseId|requestId|budget|output|stderr|stdout|previousAI|cacheWarning)$/.test(k))continue
  result[k]=publicData(v,k)
 }return result
}
