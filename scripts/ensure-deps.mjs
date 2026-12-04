// Installs backend and frontend npm packages into their own node_modules when they are
// missing or out of date with package-lock.json, and creates backend/.env from the example.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packages = [
  { name: 'backend', required: ['typescript/lib/typescript.js'] },
  { name: 'frontend', required: ['vite/bin/vite.js', 'react/index.js', 'react-dom/client.js', '@xyflow/react/package.json', '@dagrejs/dagre/package.json', 'jsdom/package.json', 'esbuild/package.json'] },
]

function fingerprint(directory) {
  const hash = createHash('sha256')
  for (const file of ['package.json', 'package-lock.json']) hash.update(readFileSync(join(directory, file)))
  return hash.update(process.versions.node.split('.')[0]).digest('hex')
}

function npm(args, cwd) {
  // npm is npm.cmd on Windows and needs a shell; args are fixed literals, never user input.
  return spawnSync(`npm ${args.join(' ')}`, { cwd, stdio: 'inherit', shell: true }).status === 0
}

for (const { name, required } of packages) {
  const directory = join(root, name)
  const modules = join(directory, 'node_modules')
  const stamp = join(modules, '.portagraph-deps')
  const expected = fingerprint(directory)
  const complete = required.every((file) => existsSync(join(modules, file)))
  const current = existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === expected
  if (complete && current) { console.log(`[deps] ${name}: up to date`); continue }
  console.log(`[deps] ${name}: installing packages (internet required)...`)
  // A second attempt helps with transient Windows/OneDrive file locks (EPERM/EBUSY).
  const ok = npm(['ci', '--no-audit', '--no-fund'], directory) || (console.log(`[deps] ${name}: retrying...`), npm(['ci', '--no-audit', '--no-fund'], directory))
  if (!ok || !required.every((file) => existsSync(join(modules, file)))) {
    console.error(`[deps] ${name}: installation failed. Check the internet connection, stop running PortaGraph/Vite windows and try again.`)
    process.exit(1)
  }
  writeFileSync(stamp, expected + '\n')
  console.log(`[deps] ${name}: installed`)
}

const env = join(root, 'backend', '.env')
if (!existsSync(env)) {
  copyFileSync(join(root, 'backend', '.env.example'), env)
  console.log('[env] Created backend\\.env from .env.example')
}
const key = readFileSync(env, 'utf8').match(/^\s*NVIDIA_API_KEY\s*=\s*(.*)$/m)?.[1]?.trim()
if (!key) console.log('[env] NVIDIA_API_KEY is empty in backend\\.env: AI explanations are off, static analysis works.')
