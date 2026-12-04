import test from 'node:test'
import assert from 'node:assert/strict'
import { aiParagraphs } from '../src/aiParagraphs.js'
test('AI text preserves explicit paragraphs, lists, paths and untrusted markup',()=>{
 const text='Факты: путь src/a.js:9.\n\n- Первый пункт\n- Второй пункт\n\n<script>alert(1)</script>'
 assert.deepEqual(aiParagraphs(text),['Факты: путь src/a.js:9.','- Первый пункт\n- Второй пункт','<script>alert(1)</script>'])
 assert.deepEqual(aiParagraphs(''),[])
})
test('legacy single-line explanation separates its existing semantic sections',()=>{
 const result=aiParagraphs('Описание проекта. ФАКТЫ — импорт отсутствует. ПРЕДПОЛОЖЕНИЯ: файл создаётся локально. КАК ПРОВЕРИТЬ: открыть src/a.js:9. КАК ИСПРАВИТЬ: восстановить файл.')
 assert.equal(result.length,5)
 assert.match(result[1],/^ФАКТЫ/)
 assert.match(result[3],/src\/a.js:9/)
})
test('long prose is split without discarding sentences',()=>{
 const sentence='Проверка ограничена доступными исходниками и сохранёнными результатами.'
 const source=Array(20).fill(sentence).join(' ')
 const result=aiParagraphs(source)
 assert.ok(result.length>1)
 assert.equal(result.join(' '),source)
})
