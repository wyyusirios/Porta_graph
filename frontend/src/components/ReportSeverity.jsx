export const reportSeverities = {
  critical: 'Критический риск',
  high: 'Высокий риск',
  medium: 'Средний риск',
  advice: 'Рекомендация',
}

export function ReportSeverity({ severity = 'high' }) {
  return <span className={`report-severity label severity-${severity}`}>{reportSeverities[severity]}</span>
}
