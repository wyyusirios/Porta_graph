# Публикация PortaGraph на Render.com (бесплатный тариф)

PortaGraph разворачивается как **один Docker-сервис**: Node-сервер отвечает на `/api/*`
и сам раздаёт собранный фронтенд (`frontend/dist`). Сайт и API живут на одном домене,
поэтому cookie сессии работает без CORS-настроек.

Файлы для деплоя: `Dockerfile`, `.dockerignore`, `render.yaml` (в корне проекта).

## Шаги

1. Загрузите проект в репозиторий GitHub (или GitLab). Файл `backend/.env` с ключами
   уже исключён через `.gitignore` — не добавляйте его вручную.
   ```powershell
   git init
   git add .
   git commit -m "PortaGraph"
   git branch -M main
   git remote add origin https://github.com/<ваш-логин>/portagraph.git
   git push -u origin main
   ```
2. На https://dashboard.render.com нажмите **New → Blueprint** и выберите репозиторий.
   Render прочитает `render.yaml` и создаст сервис `portagraph` на тарифе Free.
3. Когда Render попросит значение `NVIDIA_API_KEY`, вставьте ключ `nvapi-...`
   (можно оставить пустым — тогда не будут работать только ИИ-функции).
4. Дождитесь сборки (5–10 минут) и откройте адрес вида `https://portagraph-xxxx.onrender.com`.

Без Blueprint: **New → Web Service → репозиторий → Runtime: Docker, Instance: Free**,
Health Check Path `/api/session`, переменные окружения — как в `render.yaml`.

## Переменные окружения

| Переменная | Значение на Render | Назначение |
|---|---|---|
| `NVIDIA_API_KEY` | ваш ключ (секрет) | ИИ-анализ и ассистент |
| `NVIDIA_MODEL` | `z-ai/glm-5.3-flash` | модель NVIDIA |
| `ENABLE_DEMO_ACCOUNTS` | `false` / `true` | демо-входы `123`/`123` и `nastya`/`nastya123` |
| `RUNNER_ENABLED` | `false` | Docker-исполнитель проверок (на Render недоступен) |
| `COOKIE_SECURE`, `TRUST_PROXY` | `true` | HTTPS-cookie и реальный IP клиента для лимитов |

`HOST`, `PORT`, `STATIC_DIR`, `PORTAGRAPH_DATA_DIR` уже заданы в `Dockerfile`.

## Ограничения бесплатного тарифа

- **Данные не сохраняются между перезапусками.** На Free нет постоянного диска, а
  PortaGraph хранит пользователей и проекты в JSON-файлах (`backend/bd`). После
  каждого деплоя, перезапуска или «засыпания» всё обнуляется. Чтобы на защите/демо
  всегда был готовый вход, включите `ENABLE_DEMO_ACCOUNTS=true` — демо-аккаунты
  создаются заново при каждом старте. Для постоянного хранения нужен платный план
  с Persistent Disk (смонтируйте его в `/app/backend/bd`).
- **Засыпание после 15 минут простоя.** Первый запрос после паузы занимает ~30–60 с.
- **Нет Docker-исполнителя проверок** (Semgrep, Gitleaks, OSV, запуск тестов/сборки
  чужих репозиториев): Render не даёт запускать Docker внутри сервиса. В отчётах
  этот шаг помечается «Исполнитель отключён в настройках», а статический анализ
  репозитория, граф, отчёты и ИИ работают.
- **512 МБ памяти.** Очень большие репозитории могут не поместиться.

## Локальная проверка контейнера (по желанию, нужен Docker Desktop)

```powershell
docker build -t portagraph-render .
```

```powershell
docker run --rm -p 10000:10000 -e COOKIE_SECURE=false portagraph-render
```

Затем откройте http://localhost:10000 (`COOKIE_SECURE=false` нужен только для http без TLS).
