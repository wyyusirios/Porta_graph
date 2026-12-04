// Plain text only: never interpret repository content or model output as HTML.
export function aiParagraphs(text) {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n').trim()
  if (!normalized) return []
  const sections = normalized.replace(/([^\n])\s+(?=(?:ФАКТЫ|ФАКТ \d+|ПРЕДПОЛОЖЕНИЯ|ПОСЛЕДСТВИЯ|КАК ПРОВЕРИТЬ|КАК ИСПРАВИТЬ|ОГРАНИЧЕНИЯ(?: АНАЛИЗА)?|ВЫВОД)\s*[:—–])/giu, '$1\n\n')
  return sections.split(/\n\s*\n/).flatMap(block => {
    if (block.length <= 650 || /(^|\n)\s*(?:[-*]|\d+[.)])\s|```/.test(block)) return [block]
    const sentences = block.split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z])/u)
    const paragraphs = []
    let paragraph = ''
    for (const sentence of sentences) {
      if (paragraph && paragraph.length + sentence.length > 500) { paragraphs.push(paragraph); paragraph = '' }
      paragraph += (paragraph ? ' ' : '') + sentence
    }
    if (paragraph) paragraphs.push(paragraph)
    return paragraphs
  })
}
