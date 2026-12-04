import { spawn } from 'node:child_process'

export function execute(command, args, { timeout = 120000, maxBytes = 2000000, signal } = {}) {
  return new Promise(resolve => {
    let output = '', stderr = '', bytes = 0, stopped = false, reason = null
    const child = spawn(command, args, { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    const stop = why => { if (!stopped) { stopped = true; reason = why; child.kill(); } }
    const timer = setTimeout(() => stop('timeout'), timeout)
    const abort = () => stop('cancelled')
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
    const capture = stream => chunk => {
      bytes += chunk.length
      if (bytes > maxBytes) { stop('output_limit'); return }
      if (stream === 'out') output += chunk.toString(); else stderr += chunk.toString()
    }
    child.stdout.on('data', capture('out')); child.stderr.on('data', capture('err'))
    const finish = code => { clearTimeout(timer); signal?.removeEventListener('abort', abort); resolve({ code, output, stderr, reason }) }
    child.on('error', () => { reason = 'unavailable'; finish(null) })
    child.on('close', finish)
  })
}
