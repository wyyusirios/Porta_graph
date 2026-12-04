import { HttpError } from '../http/http-error.js'
import { describeRepository, parseRepositoryUrl } from './github.client.js'
import { githubRemote, listTree, readBlobs, withClone } from './git.client.js'
import { limits } from '../config/analysis.config.js'
import { selectFiles, redact } from '../analysis/file-selection.js'

// Downloads the newest commit of a public repository with `git clone` into a
// temporary folder and reads its sources on the server. The folder is removed
// when reading finishes.
export async function loadRepository(savedRepository, options = {}) {
  const signal = options.signal ?? AbortSignal.timeout(600000)
  const parsed = parseRepositoryUrl(savedRepository.url)
  const remote = (options.remote ?? githubRemote)(parsed.owner, parsed.repo)
  options.onProgress?.({ filesRead: 0, filesProcessed: 0, eligibleFiles: 0, treeFilesSeen: 0 })
  return withClone(remote, async ({ cwd, commit, branch }) => {
    const repository = { ...describeRepository(parsed, branch), ...savedRepository, defaultBranch: branch ?? savedRepository.defaultBranch ?? '' }
    const { tree, truncated } = await listTree(cwd, { signal })
    const { selected, inventory, eligibleFiles, treeFilesSeen } = selectFiles(tree, { byteBudget: options.byteBudget })
    const byPath = new Map(inventory.map(f => [f.path, f]))
    const files = [], warnings = []
    let bytes = 0, processed = 0
    const publish = () => options.onProgress?.({ filesRead: files.length, filesProcessed: processed, eligibleFiles, treeFilesSeen })
    const blobs = await readBlobs(cwd, selected.map(entry => entry.sha), { signal })
    for (const entry of selected) {
      signal.throwIfAborted()
      const record = byPath.get(entry.path)
      try {
        const buffer = blobs.get(entry.sha)
        if (!buffer) { record.status = 'error'; record.reason = 'download'; continue }
        if (buffer.length > limits.fileBytes) { record.status = 'limited'; record.reason = 'file_size'; continue }
        if (buffer.includes(0)) { record.status = 'excluded'; record.reason = 'binary'; continue }
        let text
        try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer) } catch { record.status = 'unsupported'; record.reason = 'encoding'; continue }
        if (bytes + buffer.length > (options.byteBudget ?? limits.totalBytes)) { record.status = 'limited'; record.reason = 'total_size'; continue }
        bytes += buffer.length
        files.push({ path: entry.path, text: redact(text), bytes: buffer.length })
        record.status = 'read'; record.bytes = buffer.length
      } finally { processed++; if (processed % 16 === 0) publish() }
    }
    files.sort((a, b) => a.path.localeCompare(b.path))
    publish()
    if (!files.length && !inventory.some(file => file.status === 'limited')) throw new HttpError(409, 'В репозитории нет доступных текстовых исходников для анализа.')
    const count = status => inventory.filter(f => f.status === status).length
    const coverage = { treeFilesSeen, eligibleFiles, filesRead: files.length, filesSentToAi: 0, filesSkipped: treeFilesSeen - files.length, treeTruncated: truncated, samplingLimited: count('limited') > 0 || count('error') > 0, bytesRead: bytes, excludedFiles: count('excluded'), unsupportedFiles: count('unsupported'), limitedFiles: count('limited'), errorFiles: count('error') }
    if (truncated || coverage.samplingLimited) warnings.push('Неполное покрытие: прочитано ' + files.length + ' из ' + eligibleFiles + ' подходящих файлов. Причины пропусков указаны в списке файлов.' + (truncated ? ' Дерево файлов получено не полностью.' : ''))
    return { repository, files, inventory, paths: tree.filter(e => e.type === 'blob' && e.mode !== '120000').map(e => e.path), warnings, coverage, commit }
  }, { signal })
}
