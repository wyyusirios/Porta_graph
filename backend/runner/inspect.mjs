import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
const projects = []
async function visit(dir, depth = 0) {
  if (depth > 4 || projects.length >= 8) return
  const entries = await readdir(dir, { withFileTypes: true })
  if (entries.some(e => e.name === 'package.json')) {
    try {
      const json = JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8'))
      const lockName = ['package-lock.json', 'npm-shrinkwrap.json'].find(name => entries.some(e => e.name === name))
      const lock = lockName ? JSON.parse(await readFile(path.join(dir, lockName), 'utf8')) : null
      // Non-registry dependencies and external links require a separate supported profile.
      const unsupported = lock && (lock.lockfileVersion < 2 || Object.values(lock.packages ?? {}).some(p => p.link || p.resolved && !/^https:\/\/registry\.npmjs\.org\//.test(p.resolved)))
      const deps = { ...json.dependencies, ...json.devDependencies }
      const scripts = json.scripts ?? {}
      const test = scripts.test ?? ''
      let framework = /vitest/.test(test) && deps.vitest ? 'vitest' : /(?:^|\s)jest(?:\s|$)/.test(test) && deps.jest ? 'jest' : /node\s+--test/.test(test) ? 'node' : null
      const testConfigured = Boolean(test) && !/echo.*no test specified/i.test(test)
      if (!testConfigured) framework = null
      projects.push({ directory: path.relative('/work', dir) || '.', scripts: Object.keys(scripts).filter(s => ['test', 'lint', 'typecheck', 'build'].includes(s)), framework, testConfigured, lock: Boolean(lock), unsupported: Boolean(unsupported), manager: lock ? 'npm' : entries.some(e => /^(yarn\.lock|pnpm-lock\.yaml|bun\.lock)$/.test(e.name)) ? 'other' : 'none', tsconfig: entries.some(e => e.name === 'tsconfig.json'), typescript: Boolean(deps.typescript), eslint: Boolean(deps.eslint), hasDependencies: Boolean(Object.keys(deps).length) })
    } catch { projects.push({ directory: path.relative('/work', dir) || '.', error: 'Некорректный package.json или lock-файл' }) }
  }
  for (const entry of entries.filter(e => e.isDirectory() && !e.name.startsWith('.') && !['node_modules', 'vendor', 'dist', 'build'].includes(e.name)).sort((a,b) => a.name.localeCompare(b.name))) await visit(path.join(dir, entry.name), depth + 1)
}
await visit('/work')
console.log(JSON.stringify({ projects }))
