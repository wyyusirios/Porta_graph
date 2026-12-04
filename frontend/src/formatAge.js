export function formatAge(time, now = Date.now()) {
  if (time === null || time === undefined) return 'готовый снимок'
  const timestamp = new Date(time).getTime()
  if (!Number.isFinite(timestamp)) return 'готовый снимок'
  const minutes = Math.max(0, Math.floor((now - timestamp) / 60000))
  if (minutes === 0) return 'только что'
  const hours = Math.floor(minutes / 60), rest = minutes % 60
  return `${hours ? `${hours} ч${rest ? ` ${rest} мин` : ''}` : `${minutes} мин`} назад`
}
