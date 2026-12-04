import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export async function inspect(port, kind) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/${kind === 'api' ? 'api/session' : ''}`, { signal: AbortSignal.timeout(2000), redirect: 'error' })
    if (!response.ok) return false
    if (kind === 'api') { const data = await response.json(); return Object.hasOwn(data, 'user') && (data.user === null || typeof data.user?.username === 'string') }
    const html = await response.text()
    return /portagraph/i.test(html) && /<html/i.test(html)
  } catch { return false }
}
async function available(port) {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
  })
}
export async function chooseService(port, kind) {
  if (await inspect(port, kind)) return { port, reuse: true }
  for (let candidate = port; candidate < port + 50; candidate++) if (await available(candidate)) return { port: candidate, reuse: false }
  throw new Error(`No free ${kind} port found near ${port}.`)
}
export async function waitForService(port, kind, timeout = 20000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (await inspect(port, kind)) return
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`${kind} did not start on port ${port}. See server messages above.`)
}
async function main() {
  const envFile = join(root, 'backend', '.env')
  if (existsSync(envFile)) process.loadEnvFile(envFile)
  const apiPort = Number(process.env.PORT ?? 3001), webPort = Number(process.env.WEB_PORT ?? 5173)
  if (![apiPort, webPort].every((p) => Number.isInteger(p) && p > 0 && p < 65485)) throw new Error('Invalid PORT or WEB_PORT.')
  const api = await chooseService(apiPort, 'api')
  let web = await chooseService(webPort, 'web')
  // An existing Vite is configured for the original API port, so do not reuse
  // it when a foreign process forced this launch onto a different API port.
  if (web.reuse && api.port !== apiPort) web = await chooseService(web.port + 1, 'web')
  console.log(`API: ${api.port} (${api.reuse ? 'already running' : 'start'})`)
  console.log(`Website: ${web.port} (${web.reuse ? 'already running' : 'start'})`)
  const url = `http://127.0.0.1:${web.port}/`
  if (process.argv.includes('--check')) { console.log(url); return }
  const children = []
  // Outbound AI/GitHub requests must honour HTTP(S)_PROXY: Node fetch ignores them without --use-env-proxy.
  const childEnv = { ...process.env, PORT: String(api.port) }
  if (!childEnv.NO_PROXY && !childEnv.no_proxy) childEnv.NO_PROXY = 'localhost,127.0.0.1,::1'
  const launch = (args, cwd) => {
    const child = spawn(process.execPath, args, { cwd, env: childEnv, stdio: 'inherit' })
    child.on('error', (error) => console.error(error.message))
    children.push(child)
  }
  const stop = () => { for (const child of children) child.kill(); process.exit() }
  process.on('SIGINT', stop); process.on('SIGTERM', stop)
  try {
    if (!api.reuse) { launch(['--use-env-proxy', join(root, 'backend', 'server.js')], root); await waitForService(api.port, 'api') }
    if (!web.reuse) { launch([join(root, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(web.port), '--strictPort'], join(root, 'frontend')); await waitForService(web.port, 'web') }
    console.log(`Open: ${url}`)
    if (process.platform === 'win32') {
      const browser = spawn('cmd.exe', ['/d', '/c', `start "" "${url}"`], { windowsHide: true, stdio: 'ignore' })
      browser.on('error', () => console.log(`Open this address manually: ${url}`))
    }
    if (children.length) console.log('Keep this window open. Ctrl+C stops only servers started by this launch.')
  } catch (error) { for (const child of children) child.kill(); throw error }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((error) => { console.error(error.message); process.exitCode = 1 })
