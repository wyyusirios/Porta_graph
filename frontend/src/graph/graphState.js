const memory=new Map()
export function graphStateKey(project,scope,revision) {
  let hash=2166136261
  for(const char of String(revision??''))hash=Math.imul(hash^char.charCodeAt(0),16777619)>>>0
  return `portagraph:graph:v1:${project}:${scope}:${hash.toString(16)}`
}
const finite=value=>Number.isFinite(value)&&Math.abs(value)<1e7
export function readGraphState(key,storage) {
  try {
    let raw=memory.get(key)
    try{raw=storage?.getItem(key)??raw}catch{}
    const state=raw?JSON.parse(raw):null
    if(!state||!['TB','LR'].includes(state.direction))return null
    const positions=Object.fromEntries(Object.entries(state.positions??{}).filter(([,p])=>finite(p?.x)&&finite(p?.y)).slice(0,512))
    const v=state.viewport
    return {...state,positions,viewport:finite(v?.x)&&finite(v?.y)&&v.zoom>=.02&&v.zoom<=2?v:undefined}
  }catch{return null}
}
export function saveGraphState(key,state,storage) {
  const raw=JSON.stringify(state);memory.set(key,raw)
  try{storage?.setItem(key,raw);return Boolean(storage)}catch{return false}
}
export function clearGraphState(key,storage) {
  memory.delete(key);try{storage?.removeItem(key)}catch{}
}
