# PortaGraph — отчёт по разделу 17 ТЗ

> Обновление: текущая интеграция снова использует OpenRouter (`openrouter.client.js`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`). Сохранённые результаты прежних провайдеров остаются совместимыми.

Дата: 03.12.2026. Ветка: `feature/real-repository-analysis`.
Исходный HEAD: `6d3e05b5392f2d18925ce69eff42ff1c3fbdbdc2`. Ветка создана от текущей рабочей копии с ранее сделанным статическим анализатором. Чужие/предыдущие изменения не откатывались. Новые коммиты не создавались; результат находится в рабочем дереве указанной ветки. Merge и push не выполнялись. Указанная пользователем ветка имеет приоритет над предложением отдельной `fix/graph-visualization` во втором документе.

## Реализованный P0

- Сохранён Node HTTP / React / Vite / JSON и Axiom. Лендинг и приложение остаются двумя страницами общей сборки.
- Подключение публичного GitHub URL на сервере; строгая валидация, canonical metadata, проверка `private === false`, запрет redirect и произвольных upstream URL. Есть основной `/repository` и совместимый старый `/repositories`. Повтор одной ссылки идемпотентен; замена через основной endpoint — 409 до внешнего запроса.
- Metadata → commit SHA → tree SHA → blobs выбранного дерева. Реальные файлы, декодирование base64, исключение symlink/submodule, secrets/lock/generated/binary, ограниченные размеры и квоты. Сведения о покрытии и пропусках сохраняются.
- Статические JS/TS/JSON-проверки, относительные импорты, npm-декларации и версии-диапазоны, циклы, рекомендации по README/тестам/CI при полном дереве, потенциально рискованные API. Есть документация по структуре/технологиям/методике, статистика расширений, фрагменты и локальный поиск. Иные языки не выдаются за проверенные парсером JS/TS; другие манифесты представлены наблюдаемыми фрагментами.
- Узлы классифицируются детерминированно по реальным путям. Модели ORM не называются БД, каталоги services — отдельными сервисами. Связи имеют действительные evidence: файл, строка, код, commit URL. Не добавляются containment/runtimes-связи ради картинки; health для real отсутствует.
- Один опциональный ограниченный OpenRouter запрос к `openrouter/free` / `:free`. Ограничены prompt, файлы, ответ и время. Нет tools, платного fallback, выполнения README/кода, сохранения сырых ответов и передачи GitHub-токена модели. Валидация component/evidence IDs и их принадлежности; AI не создаёт граф. Гипотезы маркируются. Ошибка/квота/невалидный ответ оставляет статический снимок.
- Атомарное сохранение актуального снимка в проекте, последние 10 успешных сводок, отдельная последняя попытка, сохранение старого результата при сбое. Locks: один анализ проекта, глобально два; deadline и запрет подтверждений при анализе. Повторное чтение проекта перед записью предотвращает потерю асинхронных изменений.
- Реальные результаты заполняют текущие обзор, карту, отчёты, историю, документы, исходники и поиск. Обновляется весь DTO, а не только runs. Старые схемы, source/code hash-ссылки, demo и сохранённые multi-repo проекты совместимы.
- Demo по умолчанию выключено; известные demo-логины и их сессии блокируются без явного флага. Новые проекты всегда real. Есть безопасное распознавание старого ShopFlow и фиксированные IDs будущих demo. Асинхронный scrypt сохраняет прежний формат хеша; регистрация повторно проверяет уникальность после await. Добавлены rate limits, secure cookie option, `.gitignore`, `.env.example`, CI.

## Файлы

Backend: `config/analysis.config.js`, `analysis/file-selection.js`, `component-classifier.js`, `snapshot-validation.js`, `integrations/github.client.js`, `github-source.client.js`, `upstream.js`, `openrouter.client.js`, `services/source-analysis.js`, `analysis.service.js`, `project.service.js`, `auth.service.js`; адаптированы HTTP dispatcher/routes/controllers/DTO, session-cookie, require-user, password, seed-demo, demo.config, JSON store, server и npm scripts/lockfile.

Frontend: `graph/{normalizeGraph,graphProjection,graphLayout,GraphNode,GraphCanvas}`, `pages/SystemMap.jsx`, `main.jsx`, `data.js`, `styles.css`, `components/{AnalysisMetadata,ConnectedRepositories,RepositoryTable}`, страницы Account/ConnectedWorkspace/Overview/ProjectPages/Impact/Tools/Code. Сохранены Layout, лендинг, локальные шрифты; добавлены React Flow/Dagre и lockfile. Проверки: `backend/test/*`, `frontend/test/*`, отдельный live verifier и dev-only visual harness. Документация: README, DEFENSE, данный отчёт, GRAPH_IMPLEMENTATION_REPORT, screenshots и verification summaries. Полный список текущих изменённых/новых файлов — `docs/verification/changed-files.txt` (включает сохранённые предыдущие изменения).

Runtime JSON, `.env`, скачанные исходники и node_modules в Git не добавлены. `.env.example` пустой. Лицензия всего проекта не задана — её выбор оставлен автору; лицензия шрифта сохранена.

## Тесты, сборка и clean install

| Команда | Фактический результат |
|---|---|
| `npm --prefix backend test` | 15/15 pass, включая HTTP, права владельца, restart/read, оба demo, concurrency, GitHub, schema и AI fallback |
| `npm --prefix frontend test` | 14/14 pass: нормализация, projection, Dagre, циклы/изолированные узлы, оба старых demo, DOM-проход и связанные страницы |
| `npm --prefix frontend run build` | Успех, 82 модуля; React Flow предупреждает об игнорировании `use client` в Vite, сборка не падает |
| `npm --prefix frontend audit` | 0 уязвимостей в отчёте npm на дату проверки |
| `npm --prefix frontend ci` | В рабочем каталоге заблокировано Windows EPERM из-за занятого Rollup. Зависимости восстановлены `npm install`. Та же команда с теми же package/lockfile в изолированном чистом каталоге — успешна |
| `git diff --check` | Успех; стандартные предупреждения LF/CRLF в Windows |

DOM-тесты намеренно не загружают CSS и дают предупреждение React Flow об отсутствии styles; это не визуальная проверка. В настоящем браузере локальный stylesheet загружен, ошибок console при проверке карты не обнаружено. CI добавлен, но удалённый GitHub Actions run не запускался. Node среды: 26.13.1; README рекомендует 24 LTS+.

## Live GitHub — отдельно

| Репозиторий | Commit | Результат |
|---|---|---|
| `mdn/express-locallibrary-tutorial` | `52c8a3dd5013bd59c08ff3940adac94a3116bc0f` | 59 файлов дерева, 53 подходящих, прочитано 18; 20 узлов / 17 связей; архитектурная проекция 7 карточек / 4 связи, 12 пакетов сгруппированы, 2 служебных узла скрыты |
| `octocat/Hello-World` | `7fd1a60b01f91b314f59955a4e4d4e80d8edf11d` | 1 файл, 1 узел / 0 связей, без искусственных связей; 2 рекомендации по сопровождению |
| `wyyusirios/Porta_graph` | полный снимок не получен | Анонимная квота GitHub была исчерпана во время загрузки blobs; успех не заявляется, необязательные повторные запросы не выполнялись |

Метрики и имена сохранены в `docs/verification/*-summary.json`. Полные анализируемые фрагменты — только в игнорируемом `backend/bd/verification`. Числа не зашиты в runtime. Отсутствие замечаний MDN относится только к применённым правилам и выборке.

## OpenRouter — отдельно

Live запрос **не выполнен**: ключа нет в окружении и `backend/.env`, пользователь подтвердил отсутствие ключа. Реальные прогоны имеют `meta.ai.status=disabled`, 0 файлов передано AI. Mock-тесты проверяют единственный запрос, валидное обогащение, неизвестные IDs/evidence, malformed JSON, 401/403/429/5xx, транспортный отказ, запрет платной модели и сохранность статического графа. Live AI остаётся внешним пунктом приёмки после настройки ключа.

## Browser smoke и ограничения приёмки

Проверены настоящим встроенным браузером сохранённые реальные данные MDN: 1440/1024/768/390 CSS px; `scrollWidth <= innerWidth`; группировка, полный режим 20/17, поиск mongoose/Маршруты, readable names, evidence commit URL, zoom, fit view, перемещение узла клавиатурой, прямая ссылка и F5, отсутствие console errors. Старый и новый renderer снимались на одном реальном snapshot в dev-only harness. Авторизация и сохранение проверены отдельно HTTP/DOM-тестами с временной БД; полный live браузерный проход регистрации с внешним анализом не повторялся, чтобы не расходовать квоту. Mouse-pan/drag и реальные touch-жесты не получили отдельной ручной проверки; они предоставлены React Flow. Деплой не выполнялся.

Скриншоты и визуальные подробности — GRAPH_IMPLEMENTATION_REPORT.md. Нет оснований заявлять 100% приёмку live AI/всех устройств. Ограничения анализа и однопроцессного JSON-хранилища описаны в README.

## Запуск и оставшийся P1

Закрыть предыдущие серверы, запустить `Start-PortaGraph.bat` или команды README. При необходимости создать `backend/.env` из `.env.example`: задать только серверный OpenRouter key, бесплатную модель, optional GitHub read token. Для прежних demo-логинов явно включить `ENABLE_DEMO_ACCOUNTS=true`.

P1: UI нескольких новых репозиториев, сравнение снимков, экспорт отчётов, расширение языковых анализаторов, AI-вопросы по текущему снимку. Приватные репозитории, исполнение чужого кода, полноценный SAST/SCA и автоматические исправления остаются за пределами MVP. Задачи P1 не выдаются за реализованные функции.
