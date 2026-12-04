// Single AI provider: NVIDIA API Catalog (build.nvidia.com), OpenAI-compatible chat completions.
export const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions'
export const NVIDIA_DEFAULT_MODEL = 'z-ai/glm-5.3-flash'

export function aiConfiguration(options = {}) {
  const provider = 'nvidia'
  const label = 'NVIDIA build'
  const key = String(options.key ?? process.env.NVIDIA_API_KEY ?? '').trim()
  const model = options.model ?? (process.env.NVIDIA_MODEL || NVIDIA_DEFAULT_MODEL)
  let error = null
  if (/[\r\n]/.test(key)) error = 'Некорректный серверный API-ключ.'
  else if (typeof model !== 'string' || model.length > 200 || model.includes('://') || !/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i.test(model)) error = 'Укажите NVIDIA_MODEL — точный ID модели с build.nvidia.com, например z-ai/glm-5.3-flash.'
  return { provider, label, key, model, error, endpoint: NVIDIA_ENDPOINT, headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${key}` } }
}
