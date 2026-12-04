import ts from 'typescript'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { limits } from '../config/analysis.config.js'
import { classifyComponent } from '../analysis/component-classifier.js'
import { redact } from '../analysis/file-selection.js'
import { setImmediate as yieldTurn } from 'node:timers/promises'
import { treeRules, normalizeReports } from '../analysis/report-model.js'

function* analyzeSourceSteps(name, inputs) {
  const nodes = [], edges = [], reports = [], documents = [], sourceFiles = [], repositories = []
  const warnings = inputs.flatMap((input) => input.warnings ?? [])
  const evidence = [], manifests = []
  const digest = (value) => createHash('sha256').update(value).digest('hex').slice(0, 8)
  let checked = 0, processed = 0, findingsTotal = 0, observedImports = 0
  const omittedGroups = new Set(), omittedEdges = new Set()
  const fileInventory = inputs.flatMap(input => (input.inventory ?? input.files.map(file => ({ path: file.path, status: 'read' }))).map(file => ({ ...file, repository: input.repository.fullName, repositoryId: input.repository.id, commit: input.commit })))
  const inventoryByKey = new Map(fileInventory.map(file => [file.repository + ':' + file.path, file]))
  const fileLinks = []
  function edge(from, to, proof, relationKind = 'import') {
    if (from === to || edges.some((e) => e.from === from && e.to === to)) return
    if (!from || !to) return
    if (edges.length >= limits.edges) { omittedEdges.add(from + ':' + to + ':' + relationKind); return }
    if (typeof proof === 'function') proof = proof()
    edges.push({ id: `e-${digest(`${from}:${to}:${relationKind}`)}`, from, to, type: 'shared', relationKind, confidence: 1, evidence: proof, evidenceUrl: proof?.url })
  }
  for (const { repository, files, paths, commit } of inputs) {
    const rootId = `repo-${repository.id}`
    nodes.push({ id: rootId, name: repository.fullName, label: repository.fullName, role: 'root', type: 'module', stack: repository.language ?? '', description: `Корень репозитория ${repository.fullName}.`, path: '.', classification: { method: 'observed', basis: ['.'], note: 'Репозиторий GitHub' } })
    const groups = new Map()
    function group(file) {
      const parts = file.split('/')
      const directory = parts.length === 1 ? '.' : ['src', 'packages'].includes(parts[0]) && parts.length > 2 ? parts.slice(0, 2).join('/') : parts[0]
      if (directory === '.') return rootId
      if (!groups.has(directory)) {
        if (nodes.length >= limits.nodes - inputs.length) { omittedGroups.add(rootId + ':' + directory); return rootId }
        const id = `${rootId}-${digest(directory)}`
        groups.set(directory, id)
        const basis = paths.filter((p) => p.startsWith(directory + '/')).slice(0, 3)
        nodes.push({ id, ...classifyComponent(directory, basis), stack: '', path: directory, description: `Группа файлов ${directory} в ${repository.fullName}; роль определена эвристически.` })
      }
      return groups.get(directory)
    }
    for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) group(file.path)
    for (const file of paths.filter((p) => /^(views|templates|public|static|assets|routes|controllers|models|services|tests|test|\.github)\//i.test(p)).sort()) group(file)
    function proof(file, line) {
      const code = redact(file.text.split('\n')[line - 1] ?? '').slice(0, 300)
      const id = `ev-${digest(`${repository.fullName}:${file.path}:${line}`)}`
      let existing = evidence.find((item) => item.id === id)
      if (!existing) { existing = { id, file: file.path, line, code, componentIds: [group(file.path)], url: `${repository.url}/blob/${commit}/${file.path.split('/').map(encodeURIComponent).join('/')}#L${line}` }; evidence.push(existing) }
      return existing
    }
    function finding(file, line, title, description, recommendation, severity = 'medium') {
      findingsTotal++
      if (reports.length >= limits.reports) return
      reports.push({ id: `finding-${reports.length}`, node: group(file.path), affected: [group(file.path)], title, severity,
        category: 'Статическая проверка', location: `${repository.fullName}/${file.path}:${line}`, description,
        recommendation, origin: 'static', verification: 'needs_review', evidence: [proof(file, line)], conclusion: 'Результат статического анализа; требует проверки разработчиком.' })
    }
    const knownPaths = new Set(paths)
    const sourceIds = new Map(files.map((file, index) => [file.path, `source-${sourceFiles.length + index}`]))
    let repoChecked = 0
    for (const file of files) {
      const id = group(file.path)
      const docId = `doc-${documents.length}`
      const sourceFile = { id: sourceIds.get(file.path), name: file.path, line: 1, repo: id, code: redact(file.text).slice(0, limits.snippetChars), dependencies: [], url: `${repository.url}/blob/${commit}/${file.path.split('/').map(encodeURIComponent).join('/')}#L1` }
      if (sourceFiles.length < limits.snippets) sourceFiles.push(sourceFile)
      if (evidence.length < 5000) proof(file, 1)
      const record = inventoryByKey.get(repository.fullName + ':' + file.path)
      if (record) { record.status = 'read_only'; record.reason = 'syntax_not_supported' }
      processed++
      if (processed % 16 === 0) yield { filesProcessed: processed, filesRead: inputs.reduce((n, input) => n + input.files.length, 0), repository: repository.fullName }
      if (/\.json$/i.test(file.path)) {
        repoChecked++
        if (record) { record.status = 'checked'; delete record.reason }
        try {
          if (/(?:^|\/)(?:tsconfig|jsconfig)[^/]*\.json$/.test(file.path)) {
            const config = ts.parseConfigFileTextToJson(file.path, file.text)
            if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'))
          } else {
            const json = JSON.parse(file.text)
            if (path.posix.basename(file.path) === 'package.json') {
              const dependencyObject = (value) => value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).filter(([key, version]) => typeof version === 'string' && key.length <= 214)) : {}
              manifests.push({ repositoryId: repository.id, path: file.path, name: typeof json.name === 'string' ? json.name : '', dependencies: dependencyObject(json.dependencies), devDependencies: dependencyObject(json.devDependencies), scripts: json.scripts ?? {} })
              if (!json.scripts?.test) finding(file, 1, 'Нет test script в манифесте', `В ${file.path} не найден scripts.test. Это не доказывает отсутствие тестов во всём проекте.`, 'Документируйте команду запуска тестов.', 'advice')
            }
          }
        } catch (error) { finding(file, 1, 'Некорректный JSON', error.message, 'Исправьте синтаксис JSON.', 'high') }
      }
      if (!/\.[cm]?[jt]sx?$/i.test(file.path)) continue
      repoChecked++
      if (record) { record.status = 'checked'; delete record.reason }
      try {
      const ast = ts.createSourceFile(file.path, file.text, ts.ScriptTarget.Latest, true)
      for (const diagnostic of ast.parseDiagnostics.slice(0, 10)) {
        const line = ast.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1
        finding(file, line, 'Ошибка синтаксиса', ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'), 'Исправьте синтаксис и повторите анализ.', 'high')
      }
      function visit(node) {
        const line = () => ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1
        if(ts.isCallExpression(node)) {
          const call=node.expression.getText(ast),args=node.arguments,first=args[0],value=first?.getText(ast)??''
          let rule
          if(call==='crypto.createHash'&&first&&ts.isStringLiteral(first)&&['md5','sha1'].includes(first.text))rule=['crypto.weak-hash','CWE-328','Слабый алгоритм хеширования','Используется устаревший хеш. Для паролей нужен специализированный KDF; для контроля целостности оцените модель угроз.','Для криптографической целостности используйте SHA-256 или сильнее; для паролей — scrypt/Argon2 с солью. Проверьте назначение хеша.']
          if(call==='fetch'&&/^req\.(query|body|params)\./.test(value))rule=['http.user-url','CWE-918','URL запроса получен из пользовательских данных','Наблюдается передача поля запроса в fetch. Предшествующая проверка адреса и доступность внутренних сетей требуют ручной оценки.','Разрешайте только необходимые протоколы и хосты, проверяйте DNS/IP и перенаправления, ограничьте исходящую сеть. Проверьте запрет localhost и metadata-адресов.']
          if(/\.query$/.test(call)&&first&&ts.isTemplateExpression(first)&&first.templateSpans.some(s=>/^req\.(query|body|params)\./.test(s.expression.getText(ast))))rule=['sql.user-template','CWE-89','Пользовательские данные в шаблоне SQL','Поле HTTP-запроса подставляется в аргумент query. Назначение клиента и внешняя валидация требуют проверки.','Используйте параметризованные запросы вместо интерполяции. Проверьте, что управляющие SQL-символы остаются значениями параметров.']
          if(rule){const before=reports.length;finding(file,line(),rule[2],rule[3],rule[4],'medium');if(reports.length>before)Object.assign(reports.at(-1),{origin:'security',ruleId:rule[0],cwe:rule[1],findingType:'potential_vulnerability',status:'POTENTIAL'})}
        }
        if (ts.isPropertyAssignment(node) && node.name.getText(ast).replace(/['"]/g, '') === 'rejectUnauthorized' && node.initializer.kind === ts.SyntaxKind.FalseKeyword) {
          const previousCount = reports.length
          finding(file, line(), 'Отключена проверка TLS-сертификата', 'Наблюдается настройка rejectUnauthorized: false. Если объект используется HTTPS-клиентом, подлинность сервера может не проверяться. Использование и достижимость требуют проверки.', 'Удалите rejectUnauthorized: false из настроек HTTPS-клиента. Для собственного центра сертификации задайте доверенный CA. Проверьте, что соединение с недоверенным сертификатом отклоняется.', 'medium')
          if (reports.length > previousCount) Object.assign(reports[reports.length - 1], { origin: 'security', ruleId: 'tls.reject-unauthorized', cwe: 'CWE-295', findingType: 'potential_vulnerability', status: 'POTENTIAL' })
        }
        let specifier
        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) specifier = node.moduleSpecifier.text
        if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(ast) === 'require') && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) specifier = node.arguments[0].text
        if (specifier?.startsWith('.')) {
          const target = path.posix.normalize(path.posix.join(path.posix.dirname(file.path), specifier))
          const variants = [target, ...['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.json', '/index.js', '/index.jsx', '/index.ts', '/index.tsx'].map((suffix) => target + suffix)]
          if (/\.js$/.test(target)) variants.push(target.replace(/\.js$/, '.ts'), target.replace(/\.js$/, '.tsx'))
          const resolved = variants.find((candidate) => knownPaths.has(candidate))
          if (!resolved) finding(file, line(), 'Локальный импорт не найден', `Импорт ${specifier} не разрешается в дереве файлов снимка.`, 'Проверьте путь, регистр символов и настройки сборщика. Сгенерированные файлы могут отсутствовать в Git.', 'medium')
          else {
            observedImports++
            if (fileLinks.length < 20000) fileLinks.push({ repositoryId: repository.id, from: file.path, to: resolved, line: line() })
            edge(id, group(resolved), () => proof(file, line()))
            if (sourceIds.has(resolved) && !sourceFile.dependencies.includes(sourceIds.get(resolved))) sourceFile.dependencies.push(sourceIds.get(resolved))
          }
        }
        if ((ts.isCallExpression(node) && node.expression.getText(ast) === 'eval') || (ts.isNewExpression(node) && node.expression.getText(ast) === 'Function')) {
          finding(file, line(), 'Динамическое выполнение кода', 'Найден eval или Function. При попадании недоверенных данных возможно выполнение произвольного кода.', 'Избегайте динамического выполнения; проверьте происхождение аргументов.')
        }
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && /\.(innerHTML|outerHTML)$/.test(node.left.getText(ast))) {
          finding(file, line(), 'Запись HTML напрямую', 'Найдено присваивание innerHTML/outerHTML. Если значение получено извне, возможен XSS.', 'Используйте textContent или проверенную очистку HTML.')
        }
        ts.forEachChild(node, visit)
      }
      visit(ast)
      } catch {
        repoChecked--
        if (record) { record.status = 'error'; record.reason = 'parser' }
        finding(file, 1, 'Файл не удалось разобрать', 'Парсер остановился при разборе файла. Остальные файлы продолжают проверяться.', 'Проверьте размер и структуру файла.', 'advice')
      }
    }
    checked += repoChecked
    for (const manifest of manifests.filter((m) => m.repositoryId === repository.id)) {
      const file = files.find((f) => f.path === manifest.path)
      for (const [packageName, version] of Object.entries({ ...manifest.devDependencies, ...manifest.dependencies }).sort(([a], [b]) => a.localeCompare(b))) {
        const dependencyKind = manifest.dependencies[packageName] && manifest.devDependencies[packageName] ? 'both' : manifest.dependencies[packageName] ? 'runtime' : 'development'
        const libraryId = `pkg-${repository.id}-${digest(packageName)}`
        let library = nodes.find((n) => n.id === libraryId)
        if (!library && nodes.length < limits.nodes - (inputs.length - inputs.findIndex((input) => input.repository.id === repository.id) - 1)) { library = { id: libraryId, name: packageName, type: 'library', role: 'library', packageName, version: String(version), dependencyKind, declaredIn: [], stack: 'npm', path: manifest.path, description: `Зависимость ${packageName}, объявленная в ${manifest.path}. Версия — декларация, не установленная версия.` }; nodes.push(library) }
        if (library) {
          library.declarations ??= []
          library.declarations.push({ path: manifest.path, version: String(version), dependencyKind })
          if (library.dependencyKind !== dependencyKind) library.dependencyKind = 'both'
          if (library.version !== String(version)) library.version = 'несколько диапазонов'
          library.declaredIn.push(manifest.path)
          edge(group(manifest.path), libraryId, proof(file, Math.max(1, file.text.split('\n').findIndex((line) => line.includes(`"${packageName}"`)) + 1)), 'declared_dependency')
        }
      }
    }
    if (!inputs.find((input) => input.repository.id === repository.id)?.coverage?.treeTruncated) {
      for (const { pattern, title } of treeRules) {
        if (!paths.some((p) => pattern.test(p)) && files[0]) finding(files[0], 1, title, 'Рекомендация по сопровождению на основании доступного полного дерева, не уязвимость.', 'Проверьте документацию и процесс разработки.', 'advice')
      }
    }
    repositories.push({ id: rootId, displayName: repository.fullName, url: repository.url, entryNode: rootId, type: 'module', stack: repository.language ?? '', files: files.length, description: `Изучено ${files.length} файлов; синтаксис проверен в ${repoChecked}. Commit ${commit.slice(0, 12)}.` })
  }
  const cycles = new Set()
  // A package declaration can suggest a cross-repository relationship, never a deployed runtime call.
  for (const manifest of manifests) for (const dependency of Object.keys({...manifest.devDependencies,...manifest.dependencies})) {
    const targets = manifests.filter(m => m.repositoryId !== manifest.repositoryId && m.name === dependency)
    if (targets.length !== 1 || edges.length >= limits.edges) continue
    const input = inputs.find(i => i.repository.id === manifest.repositoryId), target = targets[0]
    const file = input?.files.find(f => f.path === manifest.path)
    if (!file) continue
    const line = Math.max(1,file.text.split('\n').findIndex(text => text.includes(JSON.stringify(dependency)))+1)
    const from = `repo-${manifest.repositoryId}`, to = `repo-${target.repositoryId}`
    const proof = {id:`ev-project-${digest(`${from}:${to}:${dependency}`)}`,file:manifest.path,line,code:redact(file.text.split('\n')[line-1]).slice(0,300),componentIds:[from,to],url:`${input.repository.url}/blob/${input.commit}/${manifest.path}#L${line}`,basis:'Имя объявленной зависимости совпадает с name единственного подключённого package.json. Версия и runtime-взаимодействие не подтверждены.'}
    evidence.push(proof)
    edges.push({id:`project-${digest(`${from}:${to}:${dependency}`)}`,from,to,type:'shared',relationKind:'declared_project_dependency',confidence:0.6,evidence:proof})
  }
  const walked = new Set()
  function walk(id, trail = []) {
    if (trail.includes(id)) {
      const cycle = trail.slice(trail.indexOf(id)), key = [...cycle].sort().join(':')
      if (!cycles.has(key) && reports.length < limits.reports) {
        cycles.add(key)
        reports.push({ id: `cycle-${digest(key)}`, node: id, title: 'Циклическая зависимость групп', severity: 'advice', category: 'Статическая проверка', description: `Наблюдаемая цепочка импортов: ${[...cycle, id].join(' → ')}. Это не обязательно ошибка.`, impact: 'Цикл может усложнять сопровождение.', recommendation: 'Проверьте границы ответственности модулей.', conclusion: 'Требуется ручная оценка архитектуры.', affected: cycle, origin: 'static', verification: 'needs_review', evidence: edges.filter((e) => e.relationKind === 'import' && cycle.includes(e.from) && cycle.includes(e.to)).map((e) => e.evidence) })
      }
      return
    }
    if (walked.has(id)) return
    if (trail.length >= nodes.length) return
    for (const edge of edges.filter((e) => e.from === id && e.relationKind === 'import')) walk(edge.to, [...trail, id])
    walked.add(id)
  }
  for (const node of nodes) walk(node.id)
  nodes.forEach((node, i) => { node.x = 24 + (i % 5) * 220; node.y = 28 + Math.floor(i / 5) * 110 })
  const method = 'Базовый этап обрабатывает все доступные исходники в пределах явных лимитов, проверяет синтаксис JS/TS/JSON и локальные импорты. Другие текстовые языки индексируются, но не считаются синтаксически проверенными. Тесты, сборка, проверка типов и сканеры выполняются отдельными этапами; их результаты и ограничения доступны в разделе «Анализ».'
  const coverage = inputs.reduce((total, input) => {
    const fallback = { treeFilesSeen: input.inventory?.length ?? input.paths.length, eligibleFiles: input.files.length, filesRead: input.files.length, filesSkipped: (input.inventory?.length ?? input.paths.length) - input.files.length, bytesRead: input.files.reduce((n,f) => n + (f.bytes ?? Buffer.byteLength(f.text)), 0) }
    for (const key of ['treeFilesSeen', 'eligibleFiles', 'filesRead', 'filesSkipped', 'bytesRead']) total[key] += input.coverage?.[key] ?? fallback[key]
    total.treeTruncated ||= Boolean(input.coverage?.treeTruncated)
    total.samplingLimited ||= Boolean(input.coverage?.samplingLimited)
    return total
  }, { treeFilesSeen: 0, eligibleFiles: 0, filesRead: 0, filesSkipped: 0, bytesRead: 0, filesSentToAi: 0, treeTruncated: false, samplingLimited: false })
  coverage.syntaxCheckedFiles = checked
  coverage.readOnlyFiles = fileInventory.filter(f => f.status === 'read_only').length
  coverage.excludedFiles = fileInventory.filter(f => f.status === 'excluded').length
  coverage.unsupportedFiles = fileInventory.filter(f => f.status === 'unsupported').length
  coverage.limitedFiles = fileInventory.filter(f => f.status === 'limited').length
  coverage.errorFiles = fileInventory.filter(f => f.status === 'error').length
  coverage.inventoryFiles = fileInventory.length
  if (omittedGroups.size || omittedEdges.size) warnings.push('Карта агрегирована из-за лимита отображаемых компонентов или связей. Подробности покрытия сохранены.')
  if (findingsTotal > reports.length) warnings.push('Найдено замечаний: ' + findingsTotal + '; сохранено первых: ' + reports.length + '.')
  const meta = { schemaVersion: 3, graphCoverage: { omittedGroups: omittedGroups.size, omittedEdges: omittedEdges.size, observedImports, retainedFileLinks: fileLinks.length, findingsTotal }, kind: 'real', repository: inputs[0]?.repository, commitSha: inputs[0]?.commit, branch: inputs[0]?.repository.defaultBranch, analyzedAt: Date.now(), coverage, ai: { status: 'disabled' }, warnings }
  const extensionNames = { '.js': 'JavaScript', '.jsx': 'JavaScript/JSX', '.ts': 'TypeScript', '.tsx': 'TypeScript/TSX', '.py': 'Python', '.java': 'Java', '.go': 'Go', '.rs': 'Rust', '.sql': 'SQL', '.pug': 'Pug' }
  meta.languageFiles = {}
  meta.securityRulesVersion = 'security-v2'
  for (const input of inputs) for (const file of input.paths) { const language = extensionNames[path.posix.extname(file)]; if (language) meta.languageFiles[language] = (meta.languageFiles[language] ?? 0) + 1 }
  const doc = (title, sections) => ({ id: `doc-${documents.length}`, title, status: 'draft', summary: 'Результаты статического анализа доступных исходников.', nodes: nodes.filter((n) => n.role === 'root').map((n) => n.id), sections })
  documents.push(doc('Структура репозитория', [['Каталоги', nodes.filter((n) => n.type !== 'library').map((n) => `${n.path}: ${n.name}`).join('\n')]]))
  const otherManifests = inputs.flatMap((input) => input.files.filter((file) => /(?:^|\/)(?:pom\.xml|pyproject\.toml|requirements\.txt|go\.mod|Cargo\.toml|build\.gradle(?:\.kts)?)$/.test(file.path)).map((file) => ({ repository: input.repository.fullName, path: file.path, observedText: file.text.slice(0, 2000) })))
  documents.push(doc('Технологии и зависимости', [['Языки по расширениям', JSON.stringify(meta.languageFiles, null, 2) + '\nКоличество файлов в видимой части дерева, не LOC.'], ['npm-манифесты', JSON.stringify(manifests, null, 2).slice(0, 20000)], ['Другие манифесты', JSON.stringify(otherManifests, null, 2).slice(0, 12000) + '\nПриведён наблюдаемый текст; универсальный разбор зависимостей иных языков не заявляется.']]))
  documents.push(doc('Методика и ограничения анализа', [['Методика', method], ['Commit и покрытие', JSON.stringify({ commit: meta.commitSha, coverage }, null, 2)]]))
  const indexed = new Set(sourceFiles.map((file) => file.id)); for (const file of sourceFiles) file.dependencies = file.dependencies.filter((id) => indexed.has(id));
  return { kind: 'source', name: inputs.length === 1 ? inputs[0].repository.fullName : name, replayable: true, description: 'Схема каталогов и импортов из подключённых репозиториев GitHub.',
    summary: `Изучено файлов: ${inputs.reduce((sum, input) => sum + input.files.length, 0)}; проверено: ${checked}; замечаний: ${reports.length}.`,
    meta, evidence, manifests, fileInventory, fileLinks, sourceDescription: method, impactIntro: method, warnings, checkedFiles: checked,
    commits: inputs.map(({ repository, commit }) => ({ repository: repository.fullName, commit })),
    nodes, edges, repositories, reports, documents, sourceFiles, selectedNode: nodes[0]?.id, selectedCodeComponent: sourceFiles[0]?.repo ?? nodes[0]?.id, runs: [], examples: [sourceFiles.some((f) => f.code.includes('import')) ? 'import' : null, manifests.length ? 'package.json' : null, nodes[0]?.id].filter(Boolean).slice(0, 3),
    centralComponents: nodes.map((node) => [node.id, edges.filter((e) => e.to === node.id).length]).sort((a, b) => b[1] - a[1]).slice(0, 4),
    reviewNotes: [{ title: 'Границы проверки', description: method }, ...warnings.map((warning) => ({ title: 'Неполный анализ', description: warning }))],
    stats: [
      { label: 'репозитории', value: inputs.length, unit: '', accent: 'ash', segments: [[inputs.length, 'подключено', 'ash']] },
      { label: 'проверенные файлы', value: checked, unit: 'JS / TS / JSON', accent: 'service', segments: [[checked, 'проверено', 'service']] },
      { metric: 'reports', label: 'замечания', value: reports.length, unit: 'требуют проверки', accent: 'ember', segments: [[reports.length, 'требует проверки', 'ember']] },
    ],
  }
}

// Keep the synchronous API for pure callers; server jobs yield between file batches.
export function analyzeSources(name, inputs) {
  const iterator = analyzeSourceSteps(name, inputs)
  let step = iterator.next()
  while (!step.done) step = iterator.next()
  return normalizeReports(step.value)
}
export async function analyzeSourcesAsync(name, inputs, { signal, onProgress = () => {} } = {}) {
  const iterator = analyzeSourceSteps(name, inputs)
  while (true) {
    signal?.throwIfAborted()
    const step = iterator.next()
    if (step.done) return normalizeReports(step.value)
    onProgress(step.value)
    await yieldTurn()
  }
}
