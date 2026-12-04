# PortaGraph — итог визуализации архитектуры

> Обновление: текущая интеграция снова использует OpenRouter (`openrouter.client.js`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`). Сохранённые результаты прежних провайдеров остаются совместимыми.

Ветка `feature/real-repository-analysis`, исходный HEAD `6d3e05b5392f2d18925ce69eff42ff1c3fbdbdc2`. Новых commit/merge/push нет. Работа включает первоначально отсутствовавшую интеграцию OpenRouter; внешний live AI не проверен из-за отсутствия ключа. Пользователь попросил работать в feature-ветке, поэтому отдельная fix-ветка из приложения не создавалась.

## Что изменено

Самописный SVG canvas заменён React Flow **12.12.1** + Dagre **3.1.4**. React/ReactDOM **19.2.7**, Vite **6.4.5** сохранены. Выбрана совместимая стабильная ветка React Flow 12: первоначальная попытка latest 13 обнаружила изменение API, после чего зависимость зафиксирована на совместимой версии; итоговая сборка и browser smoke прошли. Peer React >=17 совместим с существующим React 19.

- `backend/src/analysis/component-classifier.js`: детерминированные роли по точным сегментам пути, приоритет tests/CI/config; ORM-модели не становятся БД. Реальные пути в classification.basis.
- `backend/src/services/source-analysis.js`: human-readable name/role/classification, стабильные IDs, packageName/version/dependencyKind/declaredIn/declarations, import vs declared_dependency, реальные evidence и commit URLs. Визуальный layout не записывается в backend.
- `frontend/src/graph/normalizeGraph.js`: display-only поддержка старых схем, root/пакетов/неизвестных типов и ролей; ID, endpoints и source/report/document references сохраняются.
- `graphProjection.js`: архитектурный/полный/скрытый режим, служебный фильтр, библиотечная UI-группа отдельно для каждого владельца. Неагрегируемые связи не теряются; транзитивные связи не синтезируются. В режиме «Все» — исходные узлы/рёбра с независимыми фильтрами.
- `graphLayout.js`: стабильная сортировка, Dagre TB, карточки 216×84, nodesep 48 / ranksep 90; центр преобразован в верхний левый угол. При ошибке — явная безопасная сетка. Циклы и изолированные узлы не удаляются.
- `GraphNode.jsx`, `GraphCanvas.jsx`, `SystemMap.jsx`: непрозрачные Axiom-карточки, handles, smoothstep/стрелки, выделение непосредственных соседей, pan/drag/zoom, fit/reset, mini-map desktop, поиск и раскрытие скрытого узла. Выбор/поиск не пересоздаёт layout; позиции можно менять в текущем canvas, API сохранения layout нет. Удаление, создание и редактирование связей отключены.
- `data.js`, `styles.css`: нейтральный module, все необходимые переменные типов, читаемые имена в две строки, mobile toolbar/детали ниже, reduced-motion и focus. Общие formatter используются в Overview, Impact, Docs, Search и Source Code; href сохраняет ID.
- Панель показывает роль, основание, path, наблюдаемые связи, evidence/commit, действия real-компонента. Для npm-группы — реальные пакеты/версии/декларации и раскрытие; impact/подтверждений синтетического узла нет.

## Совместимость и данные

Старые JSON и оба demo нормализуются без миграции snapshot или повторного AI. В тестах проверены сохранность IDs/координат исходника, legacy multi-repo, циклы, неизвестная роль/тип, изолированный узел, длинные имена и одна библиотека нескольких владельцев. UI-группа `view:deps:*` существует только в проекции и никогда не отправляется как component ID в storage/confirmations/impact. Старые hash-ссылки ведут к исходному ID; отсутствующий узел показывает понятное состояние.

Главный live fixture — MDN, commit `52c8a3dd5013bd59c08ff3940adac94a3116bc0f`: 18/53 подходящих файлов, 20 исходных узлов, 17 исходных связей. Основная карта: 7 UI-карточек, 4 UI-связи, 12 npm-пакетов агрегированы, 2 служебных узла скрыты. После «Показать всё» в браузере — ровно 20/17. Это результат фактической выборки, а не hardcode. Views/Public изолированы, поскольку проверяемой связи нет; Mongoose — библиотека, не искусственная MongoDB.

Hello-World: commit `7fd1a60b01f91b314f59955a4e4d4e80d8edf11d`, один узел / ноль связей. Третий live-проект `wyyusirios/Porta_graph` остановлен GitHub rate limit при blobs; его успешная новая приёмка не заявляется. Полные исходные данные в runtime-папке, санитизированные метрики — `docs/verification`.

## Реально выполненные проверки

- Backend: 15/15 tests; frontend: 14/14 tests, включая чистые projection/layout и DOM-навигацию.
- Production build успешен; CSS импортирован локально. Предупреждение Vite об `use client` не является ошибкой сборки.
- npm audit: 0 уязвимостей. Clean install тех же lockfile успешен в изолированной папке. В рабочем каталоге прямой `ci` был заблокирован Windows занятой Rollup DLL, зависимости восстановлены; это не скрыто как успешная очистка рабочей папки.
- Настоящий браузер: 1440×900, 1024×900, 768×900, 390×844 CSS viewport. Измерены `scrollWidth`: 1425 / 1009 / 753 / 375 соответственно — горизонтального overflow страницы нет. Панель внизу на узких экранах, mini-map скрыта на mobile.
- Нажатие npm-группы: список 12 реальных деклараций и runtime/development; полный режим 20/17; поиск mongoose и Маршруты; панель зависимости routes/catalog.js:4; переход/обновление прямой ссылки; zoom и fit; ArrowRight меняет x выбранного узла с 288 на 293, не перестраивая остальные позиции. Ошибок console в проверенной карте нет.
- Mouse-pan/drag, реальные touch-жесты, accessibility screen reader и все устройства отдельно не проверены. Передача этих функций React Flow не выдаётся за ручную приёмку. До/после сняты в dev-only harness на одном реальном сохранённом снимке, а не на mock. Авторизация/сохранение — отдельные HTTP/DOM-тесты; полный live UI-auth сценарий не повторялся из-за квоты.

## Скриншоты

До — renderer из исходного HEAD на том же реальном снимке:

![До, viewport 1440](docs/screenshots/mdn-before-1440.jpg)

После — архитектурный режим, viewport 1440:

![После, viewport 1440](docs/screenshots/mdn-after-1440.jpg)

[После, viewport 1024](docs/screenshots/mdn-after-1024.jpg) · [После, viewport 390](docs/screenshots/mdn-after-390.jpg).

JPEG имеют физическое разрешение browser capture; подписи обозначают заданную CSS-ширину viewport. Новые скриншоты не содержат ключей или личного аккаунта.

## Оставшиеся внешние проверки

Live OpenRouter остаётся непроверенным: пользователь сообщил, что ключа пока нет. Disabled и fallback не влияют на граф; schema/ID/evidence validation покрыта mock-тестами. Повтор третьего GitHub live-case возможен после восстановления квоты или настройки read token. Это ограниченный учебный анализ выбранных файлов, а не полная runtime-архитектура или промышленный security audit. Проект не опубликован и не развёрнут; отчёт не заявляет 100% выполнение внешней приёмки.

Запуск, флаги, ограничения и управление — README.md; полный отчёт P0 — IMPLEMENTATION_REPORT.md.
