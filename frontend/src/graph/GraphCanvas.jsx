import { activeProject } from '../navigation.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlow, Background, MiniMap, MarkerType, BaseEdge, applyNodeChanges, useReactFlow, ReactFlowProvider, useViewport } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { layoutGraph, CARD_WIDTH, CARD_HEIGHT } from './graphLayout.js'
import { GraphNode } from './GraphNode.jsx'
import { routeGraph, pathFor } from './edgeRouting.js'
import {graphStateKey,readGraphState,saveGraphState,clearGraphState} from './graphState.js'
const nodeTypes = { component: GraphNode, category: ({data}) => <div className="category-frame-title">{data.label}</div> }
function RoutedEdge({id,data,markerEnd,style,label,labelStyle,labelBgStyle}) {
  const points=data.route?.points ?? [],middle=points[Math.floor(points.length/2)]
  return points.length ? <BaseEdge id={id} path={pathFor(points)} markerEnd={markerEnd} style={style} label={label} labelX={middle.x} labelY={middle.y} labelStyle={labelStyle} labelBgStyle={labelBgStyle} /> : null
}
const edgeTypes = { routed: RoutedEdge }
function ViewControls({ reset,fit,onChanged }) {
  const { zoomIn, zoomOut } = useReactFlow(); const { zoom } = useViewport()
  return <div className="canvas-controls" role="group" aria-label="Управление картой">
    <button className="button" onClick={() => zoomOut().then(onChanged)} aria-label="Уменьшить масштаб">−</button><span>{Math.round(zoom * 100)}%</span>
    <button className="button" onClick={() => zoomIn().then(onChanged)} aria-label="Увеличить масштаб">+</button>
    <button className="button" onClick={()=>{fit();requestAnimationFrame(onChanged)}}>По размеру</button><button className="button" onClick={reset}>Вернуть исходное</button>
  </div>
}
function Canvas({ projection, selectedId, search, onSelect, onClear, focusId, visuals, storageKey, colorMode = 'types' }) {
  const storage=useMemo(()=>{try{return window.localStorage}catch{return null}},[])
  const saved=useRef(readGraphState(storageKey,storage))
  const [resetVersion,setResetVersion]=useState(0),[storageNotice,setStorageNotice]=useState('')
  const [canvasSize,setCanvasSize]=useState({width:0,height:0})
  const layout = useMemo(() => layoutGraph(projection.nodes, projection.edges,{...canvasSize,direction:saved.current?.direction}), [projection,canvasSize,resetVersion])
  const [positions, setPositions] = useState([])
  const saveAfterPositionChange=useRef(false)
  const [selectedEdge, setSelectedEdge] = useState(null)
  const routing = useMemo(() => routeGraph(positions.map(n=>({...n.data.component,position:n.position})),projection.edges,{direction:layout.direction}), [positions,projection.edges,layout.direction])
  const { getNodes,getViewport,setViewport,setCenter } = useReactFlow()
  const remember=useCallback(()=>{
    const state={direction:layout.direction??'TB',viewport:getViewport(),positions:{...(saved.current?.positions??{}),...Object.fromEntries(getNodes().filter(n=>n.type==='component').map(n=>[n.id,n.position]))}}
    saved.current=state
    if(!saveGraphState(storageKey,state,storage))setStorageNotice('Раскладка сохраняется только до закрытия страницы: хранилище браузера недоступно.')
  },[getNodes,getViewport,layout.direction,storageKey,storage])
  useEffect(()=>{if(saveAfterPositionChange.current){saveAfterPositionChange.current=false;remember()}},[positions,remember])
  const canvasRef = useRef(null)
  const fitView=useCallback(()=>{
    const flow=canvasRef.current?.querySelector('.react-flow'),nodes=getNodes().filter(n=>n.type==='component')
    if(!flow||!nodes.length)return
    const x=Math.min(...nodes.map(n=>n.position.x)),y=Math.min(...nodes.map(n=>n.position.y))
    const w=Math.max(...nodes.map(n=>n.position.x+CARD_WIDTH))-x,h=Math.max(...nodes.map(n=>n.position.y+CARD_HEIGHT))-y
    const zoom=Math.max(.02,Math.min(1,flow.clientWidth/(w*1.3),flow.clientHeight/(h*1.3)))
    setViewport({x:flow.clientWidth/2-(x+w/2)*zoom,y:flow.clientHeight/2-(y+h/2)*zoom,zoom})
  },[getNodes,setViewport])
  const restoreView=useCallback(()=>{if(saved.current?.viewport)setViewport(saved.current.viewport);else fitView()},[setViewport,fitView])
  useEffect(() => {
    if(!positions.length)return
    const timer=setTimeout(()=>restoreView(),100)
    return ()=>clearTimeout(timer)
  },[layout,positions.length,restoreView])
  useEffect(() => {
    if (!canvasRef.current || typeof ResizeObserver === 'undefined') return
    let timer,previousWidth=0
    const resize=()=>{clearTimeout(timer);timer=setTimeout(()=>{const flow=canvasRef.current?.querySelector('.react-flow');if(flow)setCanvasSize(previous=>previous.width===flow.clientWidth&&previous.height===flow.clientHeight?previous:{width:flow.clientWidth,height:flow.clientHeight});restoreView()},50)}
    const observer = new ResizeObserver(entries => {const width=entries[0]?.contentRect.width;if(width!==previousWidth){previousWidth=width;resize()} })
    observer.observe(canvasRef.current)
    resize()
    window.addEventListener('resize',resize)
    return () => { observer.disconnect(); clearTimeout(timer);window.removeEventListener('resize',resize) }
  }, [restoreView])
  useEffect(() => { setPositions(layout.nodes.map((node) => ({ id: node.id, type: 'component', position: saved.current?.positions[node.id]??node.position, width: CARD_WIDTH, height: CARD_HEIGHT, data: { component: node } }))); requestAnimationFrame(restoreView) }, [layout, restoreView])
  useEffect(() => { const id = focusId?.id ?? focusId; const node = positions.find((n) => n.id === id) ?? layout.nodes.find((n) => n.id === id); if (node) { const frame = requestAnimationFrame(() => setCenter(node.position.x + CARD_WIDTH / 2, node.position.y + CARD_HEIGHT / 2, { zoom: 1 })); return () => cancelAnimationFrame(frame) } }, [focusId, layout, setCenter])
  const related = new Set([selectedId, ...projection.edges.filter((e) => e.from === selectedId || e.to === selectedId).flatMap((e) => [e.from, e.to])])
  const matching = (n) => `${n.name} ${n.path ?? ''} ${n.packageName ?? ''} ${n.role} ${n.id} ${n.type}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())
  const nodes = positions.map((node) => ({ ...node, selected: node.id === selectedId, zIndex:1, data: { ...node.data, ports:routing.ports.get(node.id), visual: visuals?.get(node.id), direction:layout.direction, colorMode, dimmed: search ? !matching(node.data.component) : selectedId ? !related.has(node.id) : false } }))
  const relationLabel = (e) => e.relationKind === 'declared_dependency' ? 'декларация пакета' : e.relationKind === 'import' ? 'импорт' : e.type === 'http' ? 'HTTP' : e.type === 'data' ? 'данные' : 'связь'
  const edges = projection.edges.map(e => {
    const active=e.id===selectedEdge||selectedId&&(e.from===selectedId||e.to===selectedId),color=active?'#DA5C2C':'#8a8a8a',route=routing.routes.get(e.id)
    return {id:e.id,source:e.from,target:e.to,sourceHandle:route?.sourceHandle,targetHandle:route?.targetHandle,type:'routed',selectable:true,ariaLabel:relationLabel(e),label:e.id===selectedEdge?relationLabel(e):undefined,labelStyle:{fill:'#eee'},labelBgStyle:{fill:'#191919'},markerEnd:{type:MarkerType.ArrowClosed,color,width:16,height:16},className:`axiom-edge relation-${e.relationKind} edge-${e.type}`,style:{stroke:color,strokeWidth:active?2:1.5,strokeDasharray:e.relationKind==='declared_dependency'||e.relationKind==='declared_project_dependency'||(e.confidence??1)<.7?'6 5':'none',opacity: selectedId && !active ? 0.2 : 1},data:{original:e,route}}
  })
  return <div className="architecture-canvas" ref={canvasRef}>
    {layout.warning && <p role="status">{layout.warning}</p>}
    {storageNotice && <p className="small muted" role="status">{storageNotice}</p>}
    {routing.unavailable>0 && <p className="small muted graph-routing-notice" role="status">Не удалось проложить {routing.unavailable} связей: узлы перекрываются или достигнут бюджет маршрутизации. Нажмите «Вернуть исходное». Сами зависимости сохранены в инспекторе.</p>}
    <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={(changes) => {if(changes.some(c=>c.type==='position'&&c.dragging!==true))saveAfterPositionChange.current=true;setPositions((current) => applyNodeChanges(changes.filter(c=>!c.id?.startsWith('category-frame-')), current))}} onNodeClick={(_, node) => {if(node.data.component)onSelect(node.data.component)}} onPaneClick={() => { setSelectedEdge(null); onClear() }} onEdgeClick={(_, edge) => setSelectedEdge(edge.id)}
      onNodeDragStop={()=>remember()} onMoveEnd={(event)=>{if(event)remember()}}
      nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null} autoPanOnNodeFocus={false} minZoom={0.02} maxZoom={2} colorMode="dark" proOptions={{ hideAttribution: true }}
      ariaLabelConfig={{ 'node.a11yDescription.default': 'Enter — выбрать компонент, стрелки — переместить, Escape — снять выделение.', 'edge.a11yDescription.default': 'Enter — выбрать связь. Удаление недоступно.' }}>
      <Background color="#303030" gap={24} />
    </ReactFlow>
    <ViewControls fit={fitView} onChanged={()=>remember()} reset={() => {saved.current=null;clearGraphState(storageKey,storage);setResetVersion(v=>v+1);setStorageNotice('')}} />
    <MiniMap pannable zoomable style={{position:'absolute',bottom:8,right:8,width:110,height:64,margin:0}} nodeColor={(node) => node.type === 'category' ? 'transparent' : visuals?.get(node.id)?.color ?? '#505050'} maskColor="rgba(0,0,0,.7)" />
  </div>
}
export function GraphCanvas({storageScope='system-map',revision,...props}) {
  const project=activeProject()??'local'
  const shape=[props.projection.nodes.map(n=>n.id).sort(),props.projection.edges.map(e=>[e.id,e.from,e.to]).sort((a,b)=>a[0].localeCompare(b[0]))]
  const storageKey=graphStateKey(project,storageScope,JSON.stringify([revision??'',shape]))
  return <ReactFlowProvider key={storageKey}><Canvas {...props} storageKey={storageKey} /></ReactFlowProvider>
}
