export async function api(path, data, signal) {
  const options = data === undefined ? { signal } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal,
  }

  let response
  try {
    response = await fetch(`/api/${path}`, options)
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Не удалось подключиться к серверу.')
  }
  const result = await response.json().catch(() => null)
  if (response.status === 401 && !signal?.aborted && path.startsWith('projects')) {
    window.dispatchEvent(new Event('session-expired'))
  }
  if (!response.ok || !result) {
    throw Object.assign(new Error(result?.error ?? 'Сервер временно недоступен.'), { status: response.status })
  }
  return result
}
