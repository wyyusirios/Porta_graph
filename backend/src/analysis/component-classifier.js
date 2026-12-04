const rules = [
  [['test', 'tests', '__tests__'], 'test', 'infra', 'Тесты'], [['.github', '.gitlab'], 'ci', 'infra', 'Служебная инфраструктура'],
  [['config', 'configs'], 'config', 'infra', 'Конфигурация'], [['routes', 'routers'], 'router', 'module', 'Маршруты'],
  [['controllers'], 'controller', 'module', 'Контроллеры'], [['models', 'entities'], 'model', 'module', 'Модели данных'],
  [['views', 'templates'], 'view', 'frontend', 'Представления'], [['public', 'static', 'assets'], 'static', 'frontend', 'Статические ресурсы'],
  [['services'], 'service', 'module', 'Сервисный слой'], [['middleware', 'middlewares'], 'middleware', 'module', 'Middleware'],
]
export function classifyComponent(path, basis = []) {
  const segments = path.toLowerCase().split('/')
  const rule = rules.find(([names]) => names.some((name) => segments.includes(name)))
  return { role: rule?.[1] ?? 'module', type: rule?.[2] ?? 'module', name: rule?.[3] ?? path.split('/').at(-1), classification: { method: 'heuristic', basis: basis.slice(0, 3), note: rule ? 'Предполагаемая роль по сегментам пути; не отдельный runtime-сервис.' : 'Группа файлов; роль не определена.' } }
}
