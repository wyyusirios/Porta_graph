import { limits } from '../config/analysis.config.js'
export function redact(text) {
  return text.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g, '[REDACTED]')
    .replace(/(?:nvapi-[a-zA-Z0-9_-]{16,}|sk-(?:or-v1-)?[a-zA-Z0-9_-]{16,}|gh[pousr]_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,})/g, '[REDACTED]')
    .replace(/((?:password|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*["'])[^"'\n]{4,}(["'])/gi, '$1[REDACTED]$2')
}
export function classifyFile(entry) {
  const file = entry.path
  if (entry.mode === '120000' || entry.mode === '160000' || entry.type === 'commit') return { status: 'excluded', reason: 'link' }
  if (/(^|\/)(?:\.git|node_modules|vendor|dist|build|target|coverage|\.next|__pycache__)(?:\/|$)|\.(?:min\.js|map)$/i.test(file)) return { status: 'excluded', reason: 'generated' }
  if (/(?:^|\/)(?:\.env[^/]*|id_rsa|[^/]*(?:credentials|secrets?)[^/]*|(?:package|npm-shrinkwrap)-lock\.json|yarn\.lock|pnpm-lock\.yaml)$|\.(?:pem|key|p12|pfx)$/i.test(file)) return { status: 'excluded', reason: 'sensitive_or_lockfile' }
  if (/\.(?:png|jpe?g|gif|webp|ico|avif|pdf|zip|gz|tar|7z|rar|exe|dll|so|dylib|woff2?|ttf|otf|mp[34]|mov|sqlite|db|bin)$/i.test(file)) return { status: 'excluded', reason: 'binary' }
  const language = /\.[cm]?[jt]sx?$/i.test(file) ? 'javascript_typescript' : /\.json$/i.test(file) ? 'json' : /\.py$/i.test(file) ? 'python' : /\.(?:go|rs|java|c|h|cpp|hpp|cs|php|rb|sh|bash|ps1|bat|cmd|lua|sql|html|css|scss|vue|svelte|ya?ml|xml|toml|ini|cfg|conf|gradle|kts|txt|md|pug)$/i.test(file) || /(?:^|\/)(?:README|Dockerfile|Makefile|go\.mod|Cargo\.toml)$/i.test(file) ? 'text' : null
  if (!language) return { status: 'unsupported', reason: 'format' }
  if (entry.size > limits.fileBytes) return { status: 'limited', reason: 'file_size', language }
  return { status: 'pending', language }
}
export function selectFiles(tree, { byteBudget = limits.totalBytes } = {}) {
  const inventory = tree.filter(e => ['blob', 'commit'].includes(e.type)).map(e => ({ path: e.path, bytes: e.size ?? null, ...classifyFile(e) }))
  inventory.sort((a,b) => a.path.localeCompare(b.path))
  const byPath = new Map(tree.map(e => [e.path, e]))
  const eligible = inventory.filter(e => e.status === 'pending')
  function priority(p) { return /(?:^|\/)(?:package\.json|README(?:\.md)?|go\.mod|pyproject\.toml)$/i.test(p) ? 0 : 1 }
  eligible.sort((a,b) => priority(a.path) - priority(b.path) || a.path.localeCompare(b.path))
  const selected = []
  let bytes = 0
  for (const file of eligible) {
    if (selected.length >= limits.files || bytes + (file.bytes ?? limits.fileBytes) > byteBudget) { file.status = 'limited'; file.reason = selected.length >= limits.files ? 'file_count' : 'total_size'; continue }
    selected.push(byPath.get(file.path)); bytes += file.bytes ?? limits.fileBytes
  }
  return { selected, inventory, eligibleFiles: eligible.length + inventory.filter(file => file.reason === 'file_size').length, treeFilesSeen: inventory.length }
}
