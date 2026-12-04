import { HttpError } from '../http/http-error.js'
export async function boundedText(response, maximum) {
  const chunks = []; let size = 0
  for await (const chunk of response.body) { size += chunk.length; if (size > maximum) throw new HttpError(502, 'Ответ внешнего сервиса превышает лимит.'); chunks.push(chunk) }
  return Buffer.concat(chunks).toString('utf8')
}
