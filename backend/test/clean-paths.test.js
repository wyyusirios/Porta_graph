import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp,writeFile,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serveStatic } from '../src/http/static-files.js'
test('refreshing clean app paths serves app HTML but never API or unknown paths',async()=>{
 const root=await mkdtemp(join(tmpdir(),'portagraph-paths-')),old=process.env.STATIC_DIR;process.env.STATIC_DIR=root
 try {
 await writeFile(join(root,'app.html'),'application');await writeFile(join(root,'index.html'),'landing')
 for(const path of ['/assistant','/map/repo-1','/findings/document/analysis-1/problem','/projects']){let code,ended=false;const handled=await serveStatic({method:'HEAD'},{writeHead(c,headers){code=c;assert.equal(headers['Content-Length'],11)},end(){ended=true}},path);assert.equal(handled,true);assert.equal(code,200);assert.equal(ended,true)}
 for(const path of ['/api/session','/unknown','/missing.js'])assert.equal(await serveStatic({method:'HEAD'},{},path),false)
 }finally{if(old===undefined)delete process.env.STATIC_DIR;else process.env.STATIC_DIR=old;await rm(root,{recursive:true,force:true})}
})
