import { types } from '../data.js'
import { useWorkspaceData } from '../workspaceData.js'
import { HealthBadge } from './Health.jsx'

function fileCountLabel(count) {
  const units = count % 10
  if (count % 100 >= 11 && count % 100 <= 14) return 'файлов'
  if (units === 1) return 'файл'
  return units >= 2 && units <= 4 ? 'файла' : 'файлов'
}

export function RepositoryTable({ rows, expanded = true }) {
  const { repositories, nodesById } = useWorkspaceData()
  return (
    <div className="table-scroll" role="region" aria-label="Таблица репозиториев">
      <table role="table">
        <thead role="rowgroup">
          <tr role="row"><th scope="col">Репозиторий</th><th scope="col">Роль</th><th scope="col">Здоровье</th><th scope="col">Назначение</th></tr>
        </thead>
        <tbody id="repository-rows" role="rowgroup">
          {(rows ?? repositories).slice(0, expanded ? undefined : 3).map((repo) => (
            <tr key={repo.id} role="row">
              <th scope="row" role="rowheader" className="repo-name">
                {nodesById.has(repo.entryNode ?? repo.id) ? <a href={`#/map/${repo.entryNode ?? repo.id}`}>{repo.displayName ?? repo.id}</a> : repo.displayName ?? repo.id}
                {repo.stack === 'MONOREPO' && <span className="file-count"> (монорепозиторий)</span>}
                {repo.files !== undefined && <span className="file-count"> ({repo.files} {fileCountLabel(repo.files)})</span>}
              </th>
              <td role="cell" className={`repo-role type-${repo.type}`}>{types[repo.type].label}{repo.confidence && ` (${repo.confidence.toFixed(2)})`}</td>
              <td role="cell" className="repo-health"><HealthBadge score={repo.health} issues={repo.issues} /></td>
              <td role="cell" className="repo-description">{repo.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
