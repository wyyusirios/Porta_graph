import { useEffect } from 'react'
import { Handle, Position, useUpdateNodeInternals } from '@xyflow/react'
import { roleNames } from './normalizeGraph.js'
export function GraphNode({ data }) {
  const node = data.component
  const visual = data.visual
  const horizontal=data.direction==='LR',portStyle=port=>horizontal?{top:port.offset}:{left:port.offset}
  const updateInternals=useUpdateNodeInternals(),portKey=JSON.stringify(data.ports)
  useEffect(()=>{updateInternals(node.id)},[node.id,portKey,horizontal,updateInternals])
  const style = visual ? { '--type': visual.color, '--type-ink': visual.color.toLowerCase()==='#606060'?'#b4b4b4':visual.color, '--type-border': visual.color, '--type-surface': '#111111', '--type-selected': '#191919' } : undefined
  return <div style={style} className={`axiom-node type-${node.type}${data.dimmed ? ' is-dimmed' : ''}`} title={`${node.name}\n${node.path ?? ''}\n${visual?.label ?? ''}`} aria-label={`${node.name}, ${visual?.label ?? roleNames[node.role]}`}>
    {(data.ports?.target.length ? data.ports.target : [{id:'target',offset:horizontal?42:108}]).map(port => <Handle key={port.id} id={port.id} type="target" position={horizontal?Position.Left:Position.Top} style={portStyle(port)} isConnectable={false} />)}
    <div className="axiom-node-title"><span className="type-marker" aria-hidden="true" />{node.name}</div>
    <div className="axiom-node-caption">{data.colorMode === 'risks' ? `${visual.potential ? '? ' : ''}${visual.label}${visual.count ? `: ${visual.count}` : ''}` : <>{node.synthetic ? 'декларации пакетов' : roleNames[node.role]}{node.version ? `, ${node.version}` : node.stack ? `, ${node.stack}` : ''}</>}</div>
    {(data.ports?.source.length ? data.ports.source : [{id:'source',offset:horizontal?42:108}]).map(port => <Handle key={port.id} id={port.id} type="source" position={horizontal?Position.Right:Position.Bottom} style={portStyle(port)} isConnectable={false} />)}
  </div>
}
