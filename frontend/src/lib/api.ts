import { auth } from './firebase'

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const token = await auth?.currentUser?.getIdToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  else if (import.meta.env.VITE_DEMO_MODE === 'true') headers.set('Authorization', 'Bearer dev-token')
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 90_000)
  try {
    const response = await fetch(`${import.meta.env.VITE_API_URL ?? ''}${path}`, {
      ...init,
      headers,
      signal: init.signal ?? controller.signal,
    })
    const body: unknown = await response.json().catch(() => ({}))
    if (!response.ok) {
      const message = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
        ? body.error
        : `Request failed (${response.status}).`
      throw new Error(message)
    }
    return body as T
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('This request timed out. Check your connection and retry.')
    if (error instanceof TypeError) throw new Error(navigator.onLine ? 'The Study AI service could not be reached. Please retry.' : 'You are offline. Your text is preserved; reconnect and retry.')
    throw error
  } finally {
    window.clearTimeout(timeout)
  }
}
