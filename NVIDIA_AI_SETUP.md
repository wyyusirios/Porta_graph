# Подключение ИИ через NVIDIA build (build.nvidia.com)

PortaGraph использует единственный AI-провайдер — NVIDIA API Catalog. API совместим с OpenAI Chat Completions:
`POST https://integrate.api.nvidia.com/v1/chat/completions`, авторизация `Authorization: Bearer nvapi-...`.

## 1. Получить ключ

1. Войдите на https://build.nvidia.com (аккаунт NVIDIA).
2. Откройте любую модель, например GLM-5.3 Flash (`z-ai/glm-5.3-flash`), и нажмите **Get API Key** → **Generate Key**.
3. Скопируйте ключ вида `nvapi-...`. Он показывается один раз.

## 2. Указать ключ

Создайте `backend/.env` (или скопируйте `backend/.env.example`) и заполните:

```dotenv
NVIDIA_API_KEY=nvapi-ваш-ключ
NVIDIA_MODEL=z-ai/glm-5.3-flash
```

Файл игнорируется Git. Ключ используется только сервером и не передаётся в браузер. После изменения перезапустите backend.

## 3. Выбор модели

`NVIDIA_MODEL` — точный ID модели со страницы build.nvidia.com (формат `организация/модель`). Модель должна поддерживать chat completions. Подходят, например:

- `z-ai/glm-5.3-flash` — GLM-5.3 Flash (по умолчанию). В ID версия пишется через точку; `glm-5-3-flash` из адреса страницы — не ID модели;
- `meta/llama-3.3-70b-instruct`;
- `qwen/qwen2.5-coder-32b-instruct`;
- `deepseek-ai/deepseek-r1` — рассуждающая модель; блок `<think>…</think>` отбрасывается автоматически.

Список моделей зависит от аккаунта — сверяйтесь с сайтом.

## 4. Проверка

```powershell
node --env-file-if-exists=backend/.env backend/scripts/verify-ai.mjs <сохранённый-снимок.json>
```

## Поведение при ошибках

Без ключа, при 401/403/429, timeout (90 с) или невалидном ответе сохраняется статический результат анализа. Автоматического переключения на другие сервисы нет. Бесплатный доступ NVIDIA ограничен по частоте запросов и кредитам.
