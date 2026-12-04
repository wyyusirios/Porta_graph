import { spawn } from 'node:child_process'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { projectDetailsDto } from '../backend/src/dto/project.dto.js'
const root=resolve('.'),out=resolve(process.env.PORTAGRAPH_UI_ARTIFACTS ?? '.verification/responsive')
await mkdir(out,{recursive:true})
const projects=JSON.parse(await readFile('backend/bd/projects.json','utf8'))
const project=projects.find(p=>p.snapshot?.meta?.kind==='real' && p.repositories?.length>1) ?? projects.find(p=>p.snapshot?.meta)
if(!project)throw Error('Real saved snapshot required for browser checks')
const fixture=projectDetailsDto({project,snapshot:project.snapshot})
const profile=resolve('.verification',`browser-profile-${process.pid}`)
const browser=spawn(process.env.EDGE_PATH ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'})
let socket
try {
  let port
  for(let i=0;i<100;i++){try{port=Number((await readFile(resolve(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break}catch{await wait(100)}}
  if(!port)throw Error('Headless browser did not start')
  const info=await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()
  socket=new WebSocket(info.webSocketDebuggerUrl)
  await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no})
  let counter=0,sessionId
  const pending=new Map()
  const send=(method,params={},session=sessionId)=>new Promise((resolve,reject)=>{
    const id=++counter,timer=setTimeout(()=>{pending.delete(id);reject(Error(`CDP timeout ${method}`))},30000)
    pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(session?{sessionId:session}:{})}))
  })
  const errors=[]
  socket.onmessage=event=>{
    const m=JSON.parse(event.data),p=pending.get(m.id)
    if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);return}
    if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text)
    if(m.method==='Fetch.requestPaused'){
      const {requestId,request}=m.params
      let payload=request.url.endsWith('/api/session')?{user:{id:'ui-check',username:'Проверка интерфейса'}}:fixture
      if(request.method!=='GET')payload={error:'Browser verification does not execute mutations'}
      send('Fetch.fulfillRequest',{requestId,responseCode:request.method==='GET'?200:409,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(payload)).toString('base64')}).catch(e=>{ if (!e.message.includes('Invalid InterceptionId')) errors.push(e.message) })
    }
  }
  const target=await send('Target.createTarget',{url:'about:blank'},null)
  sessionId=(await send('Target.attachToTarget',{targetId:target.targetId,flatten:true},null)).sessionId
  await send('Page.enable');await send('Runtime.enable')
  await send('Fetch.enable',{patterns:[{urlPattern:'*/api/*'}]})
  const rows=[]
  const base=process.env.PORTAGRAPH_UI_URL ?? 'http://127.0.0.1:5173'
  for(const width of (process.env.UI_WIDTHS ? process.env.UI_WIDTHS.split(',').map(Number) : [1920,1440,1024,768,390])){
    await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false})
    await wait(250)
    for(const page of (process.env.UI_PAGES ? process.env.UI_PAGES.split(',') : ['landing','overview','repositories','analysis','map','changes','security','assistant','impact','docs','source'])){
      await send('Page.navigate',{url:page==='landing'?base+'/':`${base}/app.html?project=ui-check#/${page}`})
      await wait(550)
      const measurement=await send('Runtime.evaluate',{expression:`JSON.stringify({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,title:document.title,main:Boolean(document.querySelector('main')),navLinks:document.querySelectorAll('.sidebar .nav-link').length,overflow:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+2&&r.width>0&&getComputedStyle(e).position!=='fixed'&&!e.closest('.react-flow,.table-scroll,.file-coverage-table,pre')}).slice(0,8).map(e=>e.className)})`,returnByValue:true})
      const row={page,...JSON.parse(measurement.result.value)};rows.push(row)
      if(page==='map') { const frames=await send('Runtime.evaluate',{expression:`JSON.stringify([...document.querySelectorAll('.react-flow__node-category')].map(e=>({text:e.textContent,flowWidth:e.closest('.react-flow').getBoundingClientRect().width,style:e.getAttribute('style'),rect:{x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}})))`,returnByValue:true}); row.frames=JSON.parse(frames.result.value) }
      if(process.env.CHECK_GRAPH && page==='map' && width===1440) {
        const check=await send('Runtime.evaluate',{expression:`(async()=>{
          const pause=()=>new Promise(r=>setTimeout(r,150));
          const state=()=>JSON.stringify({nodes:[...document.querySelectorAll('.react-flow__node-component')].map(n=>[n.dataset.id,n.style.transform]),viewport:document.querySelector('.react-flow__viewport').style.transform,paths:[...document.querySelectorAll('.react-flow__edge-path')].map(e=>e.getAttribute('d'))});
          const before=state();[...document.querySelectorAll('.map-modes button')].find(b=>b.textContent==='По критичности').click();await pause();
          const modeStable=state()===before;
          document.querySelector('.react-flow__node-component').dispatchEvent(new MouseEvent('click',{bubbles:true}));await pause();
          return JSON.stringify({modeStable,selectionStable:state()===before,inspector:Boolean(document.querySelector('[aria-label="Выбранный компонент"]')),highlightedEdges:[...document.querySelectorAll('.react-flow__edge-path')].filter(e=>e.style.stroke==='#DA5C2C'||e.style.stroke==='rgb(218, 92, 44)').length,routeWarning:document.body.textContent.includes('Не удалось проложить'),settingsInInspector:Boolean(document.querySelector('.map-settings .map-settings-filters')),project:new URLSearchParams(location.search).get('project')});
        })()`,awaitPromise:true,returnByValue:true})
        row.interactions=JSON.parse(check.result.value)
        if(!row.interactions.modeStable||!row.interactions.selectionStable||!row.interactions.inspector||row.interactions.routeWarning||row.interactions.settingsInInspector||row.interactions.project!=='ui-check')errors.push('Graph interaction regression: '+JSON.stringify(row.interactions))
      }
      await writeFile(resolve(out,'results.json'),JSON.stringify({rows,errors},null,2))
      if(!process.env.NO_SCREENSHOTS && (width===1440||width===390)) { try { const screenshot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false}); await writeFile(resolve(out,`${page}-${width}.png`),Buffer.from(screenshot.data,'base64')) } catch(error) { errors.push(`${page}-${width}: ${error.message}`) } }
      if(process.env.CHECK_SIDEBAR && page==='map' && width===390) {
        await send('Runtime.evaluate',{expression:`document.querySelector('.menu-toggle').click()`})
        await wait(100)
        const screenshot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})
        await writeFile(resolve(out,'sidebar-mobile.png'),Buffer.from(screenshot.data,'base64'))
        await send('Runtime.evaluate',{expression:`document.querySelector('#mobile-menu [data-section="assistant"]').click()`})
        await wait(100)
        const expanded=await send('Runtime.evaluate',{expression:`document.querySelector('#mobile-menu').open && document.querySelector('#mobile-menu [data-section="assistant"]').getAttribute('aria-expanded')==='true'`,returnByValue:true})
        if(!expanded.result.value)errors.push('Mobile parent did not expand inside open drawer')
        await send('Runtime.evaluate',{expression:`document.querySelector('#mobile-menu a[href="#/docs"]').click()`})
        await wait(150)
        const selected=await send('Runtime.evaluate',{expression:`!document.querySelector('#mobile-menu').open && document.querySelector('main').dataset.page==='docs' && document.querySelector('.sidebar [data-section="assistant"]').getAttribute('aria-expanded')==='true' && new URLSearchParams(location.search).get('project')==='ui-check'`,returnByValue:true})
        if(!selected.result.value)errors.push('Mobile child navigation lost route, project or drawer state')
      }
    }
  }
  await writeFile(resolve(out,'results.json'),JSON.stringify({rows,errors},null,2))
  const failures=rows.filter(r=>r.scrollWidth>r.width+2||!r.main||r.page!=='landing'&&r.navLinks!==6||r.frames?.some(f=>f.style.includes('visibility: hidden')||!f.rect.width))
  console.log(JSON.stringify({checks:rows.length,failures,errors,artifacts:out},null,2))
  if(failures.length||errors.length)process.exitCode=1
}finally{socket?.close();browser.kill()}
