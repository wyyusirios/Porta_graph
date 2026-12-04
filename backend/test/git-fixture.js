import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

// Creates a real local git repository; tests clone it instead of github.com.
export function gitFixture(files = {}, { empty = false, branch = 'main' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'portagraph-fixture-'))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' })
  git('init', '--quiet', '-b', branch)
  if (empty) return dir
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    if (content && typeof content === 'object' && content.symlink) { try { symlinkSync(content.symlink, join(dir, path)) } catch { continue } }
    else writeFileSync(join(dir, path), content)
  }
  git('add', '-A')
  git('commit', '--quiet', '-m', 'fixture')
  return dir
}

export function head(dir) {
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir }).toString().trim()
}
