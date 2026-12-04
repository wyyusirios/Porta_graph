import { setTimeout as delay } from 'node:timers/promises'
import { boundedText } from './upstream.js'

const transientCodes = new Set(['ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT', 'EAI_AGAIN', 'ETIMEDOUT'])
export function networkCode(error) {
  const code = error?.cause?.code ?? error?.code
  return transientCodes.has(code) ? code : undefined
}

// Reuse exactly the same payload and provider. Never retry auth, payment or invalid model responses.
export async function requestAI(url, options, { fetchImpl, retry = false, onAttempt = () => {}, wait = delay } = {}) {
  for (let attempt = 1; ; attempt++) {
    options.signal?.throwIfAborted()
    onAttempt(attempt)
    try {
      const response = await fetchImpl(url, options)
      return { response, text: response.ok ? await boundedText(response, 64000) : null }
    } catch (error) {
      if (!retry || attempt >= 3 || options.signal?.aborted || !networkCode(error)) throw error
      await wait(attempt === 1 ? 500 : 1500, undefined, { signal: options.signal })
    }
  }
}
