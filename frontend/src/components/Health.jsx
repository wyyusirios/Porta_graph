export const healthLevels = [
  { id: 'bad', min: 0, max: 49, size: 50, icon: '✕', label: 'плохо' },
  { id: 'warn', min: 50, max: 79, size: 30, icon: '▲', label: 'внимание' },
  { id: 'ok', min: 80, max: 100, size: 20, icon: '✓', label: 'хорошо' },
]

export function healthLevel(score) {
  if (typeof score !== 'number') return undefined
  return healthLevels.find(({ min, max }) => score >= min && score <= max)
}

export function HealthBadge({ score, issues, showLabel = false }) {
  const level = healthLevel(score)
  if (!level) return <span className="muted" aria-label="нет оценки">–</span>

  return (
    <span className={`health-badge health-${level.id}`} title={issues?.join(', ') || level.label}>
      {showLabel ? `${level.icon} ${level.label}` : <>{score} {level.icon}<span className="sr-only">, {level.label}</span></>}
    </span>
  )
}

export function HealthDetails({ score, issues }) {
  const level = healthLevel(score)

  return (
    <section className="panel-section">
      <h3 className="label">здоровье</h3>
      <div className={`health-summary health-${level.id}`}>
        <strong>{score}</strong>
        <span className="muted">/ 100</span>
        <HealthBadge score={score} issues={issues} showLabel />
      </div>
      {issues?.length ? <ul className="health-issues">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul> : <p>проблем не найдено</p>}
      <div className="health-range" aria-label="Шкала здоровья">
        {healthLevels.map((item) => (
          <div key={item.id} className={`health-${item.id}`} aria-current={item.id === level.id ? 'true' : undefined} style={{ flexGrow: item.size }}>
            <span className="health-range-bar" />
            <span>{item.label}<br />{item.min}–{item.max}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
