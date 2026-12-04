import test from 'node:test'
import assert from 'node:assert/strict'
import {indexReportDocuments,searchReportDocuments,documentPriority} from '../src/reportLibrarySearch.js'
const docs=[{id:'a',title:'Проект Альфа',time:new Date(2026,11,3,14,30).getTime(),type:'security',aiSummary:'Сбой проверки сертификата',findings:[{severity:'critical',recommendation:'Обновить библиотеку',evidence:[{file:'src/socket.js',code:'socket_connect'}]}],architecture:{nodes:[{name:'Хранилище'}]},commits:[{repository:'owner/service'}]}, {id:'b',title:'Проект Бета',time:new Date(2026,11,4,10).getTime(),findings:[{severity:'advice'}]}, {id:'c',title:'Без даты',findings:[]}]
test('report search covers dates without leading zeroes, AI explanations, findings and nested public content',()=>{
 const index=indexReportDocuments(docs)
 for(const query of ['3.12','03.12','3.12.2026','2026-12-03','альфа','СЕРТИФИКАТА','обновить','socket_connect','хранилище','owner/service','критический','альфа 3.12 сертификата'])assert.deepEqual(searchReportDocuments(index,query).map(d=>d.id),['a'],query)
 assert.deepEqual(searchReportDocuments(index,'несуществующая ошибка'),[])
 assert.equal(searchReportDocuments(index,'   ').length,3)
 const hidden=indexReportDocuments([{...docs[0],aiContext:{code:'PRIVATE_CONTEXT_ONLY'}}])
 assert.deepEqual(searchReportDocuments(hidden,'PRIVATE_CONTEXT_ONLY'),[])
})
test('date and highest-priority sorting is stable, does not mutate documents and puts missing dates last',()=>{
 const index=indexReportDocuments(docs)
 assert.deepEqual(searchReportDocuments(index,'','newest').map(d=>d.id),['b','a','c'])
 assert.deepEqual(searchReportDocuments(index,'','oldest').map(d=>d.id),['a','b','c'])
 assert.deepEqual(searchReportDocuments(index,'','severity').map(d=>d.id),['a','b','c'])
 assert.deepEqual(docs.map(d=>d.id),['a','b','c'])
 assert.equal(documentPriority(docs[0]).rank,4)
 assert.equal(documentPriority(docs[2]).label,'Без замечаний')
})
