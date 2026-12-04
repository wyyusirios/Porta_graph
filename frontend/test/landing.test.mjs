import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { JSDOM } from 'jsdom'
const html=await readFile(new URL('../index.html',import.meta.url),'utf8')
test('approved landing sections remain unchanged, including statistics and workflow',async()=>{
  const protectedSections=JSON.parse(await readFile(new URL('../../docs/landing-protected.json',import.meta.url),'utf8'))
  const sections=[...html.matchAll(/<section\b[\s\S]*?<\/section>/g)].map(m=>m[0])
  for(const record of protectedSections){const section=sections.find(s=>s.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1]?.replace(/<[^>]+>/g,'')===record.heading);assert.ok(section,record.heading);assert.equal(createHash('sha256').update(section.replace(/\r\n/g,'\n')).digest('hex'),record.sha256,record.heading)}
})
test('landing demo is explicitly labelled and controls update mode and inspector locally',async()=>{
  const dom=new JSDOM(html,{runScripts:'outside-only',url:'http://localhost/'}),d=dom.window.document
  dom.window.eval(await readFile(new URL('../src/landing.js',import.meta.url),'utf8'))
  assert.match(d.querySelector('#architecture-demo').textContent,/на демонстрационных данных/)
  d.querySelector('[data-demo-mode="risks"]').click()
  assert.equal(d.querySelector('.demo-workspace').dataset.mode,'risks')
  d.querySelector('[data-demo-node="database"]').click()
  assert.equal(d.querySelector('.demo-inspector h3').textContent,'База данных')
  assert.equal(d.querySelector('[data-demo-details]').hidden,false)
  assert.equal(d.querySelector('[data-demo-placeholder]').hidden,true)
  assert.match(d.querySelector('[data-demo-purpose]').textContent,/Хранилище/)
  assert.match(d.querySelector('[data-demo-status]').textContent,/средней/)
  assert.equal(d.querySelectorAll('[data-demo-source].is-highlighted').length,1)
  assert.equal(d.querySelector('.is-highlighted').dataset.demoTarget,'database')
  d.querySelector('[data-demo-node="api"]').click()
  assert.match(d.querySelector('[data-demo-status]').textContent,/критическая/)
  assert.equal(d.querySelectorAll('[data-demo-source].is-highlighted').length,3)
  d.querySelector('[data-demo-mode="types"]').click()
  assert.equal(d.querySelectorAll('[data-demo-source].is-highlighted').length,3)
  d.querySelector('[data-demo-node="frontend"]').click()
  assert.equal(d.querySelectorAll('[data-demo-source].is-highlighted').length,1)
  assert.equal(d.querySelector('.is-highlighted').dataset.demoSource,'frontend')
  assert.equal(d.querySelector('.is-highlighted').getAttribute('marker-end'),'url(#demo-arrow-selected)')
  assert.equal(d.querySelectorAll('[data-demo-node][aria-pressed="true"]').length,1)
  for(const link of d.querySelectorAll('a[href^="#"]'))assert.ok(d.querySelector(link.getAttribute('href')),link.getAttribute('href'))
  assert.ok(d.querySelector('a[href="app.html"]'))
  assert.equal(d.querySelectorAll('.capability-card').length,7)
  dom.window.close()
})
test('hero arrow rows have consistent spacing and four chevrons per stripe and consistent row spacing',async()=>{
  const svg=await readFile(new URL('../public/landing/arrow-field.svg',import.meta.url),'utf8')
  const rows=new Map()
  for(const match of svg.matchAll(/M(-?\d+) (\d+)l8 6-8 6/g)){const y=Number(match[2]);rows.set(y,(rows.get(y)??0)+1)}
  assert.equal(rows.size,19);assert.ok([...rows.values()].every(count=>count===12))
  const ys=[...rows.keys()].sort((a,b)=>a-b);for(let i=1;i<ys.length;i++)assert.equal(ys[i]-ys[i-1],24)
})
