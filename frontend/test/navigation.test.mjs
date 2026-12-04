import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { JSDOM } from 'jsdom'
const result=await build({entryPoints:[new URL('../src/navigation.js',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],bundle:true,write:false,format:'iife',globalName:'Navigation'})
function open(url,project){const dom=new JSDOM('<a href="#/analysis">Analysis</a><a href="?">Projects</a>',{url,runScripts:'outside-only'});if(project)dom.window.sessionStorage.setItem('portagraph:active-project',project);dom.window.eval(result.outputFiles[0].text);return dom}
test('legacy project links become short paths and preserve project context on refresh',()=>{
 const dom=open('https://example.com/app.html?project=one#/assistant');const w=dom.window,n=w.Navigation;n.initializeNavigation()
 assert.equal(w.location.pathname,'/assistant');assert.equal(w.location.search,'');assert.equal(w.location.hash,'');assert.equal(n.activeProject(),'one')
 const reload=open(w.location.href,w.sessionStorage.getItem('portagraph:active-project'));reload.window.Navigation.initializeNavigation();assert.equal(reload.window.Navigation.activeProject(),'one');reload.window.close();dom.window.close()
})
test('clean navigation and back preserve distinct project history and projects page stays unscoped',async()=>{
 const dom=open('https://example.com/app.html?project=one#/overview'),w=dom.window,n=w.Navigation;n.initializeNavigation();const off=n.subscribeNavigation(()=>{})
 w.document.querySelector('a').click();assert.equal(w.location.pathname,'/analysis');assert.equal(n.activeProject(),'one')
 w.history.pushState({projectId:'two'},'','/assistant');w.dispatchEvent(new w.PopStateEvent('popstate'));assert.equal(n.activeProject(),'two')
 w.history.back();await new Promise(r=>setTimeout(r,30));assert.equal(w.location.pathname,'/analysis');assert.equal(n.activeProject(),'one')
 w.document.querySelectorAll('a')[1].click();assert.equal(w.location.pathname,'/projects');assert.equal(n.activeProject(),null)
 off();dom.window.close()
})
