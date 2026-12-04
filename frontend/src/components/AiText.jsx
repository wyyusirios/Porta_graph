import { aiParagraphs } from '../aiParagraphs.js'
export function AiText({ text }) {
  return <div className="ai-text">{aiParagraphs(text).map((paragraph,index)=><p key={index}>{paragraph}</p>)}</div>
}
