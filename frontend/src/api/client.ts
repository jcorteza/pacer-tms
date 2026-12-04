/** A failed API call. Status 0 means the server could not be reached at all. */
export class ApiError extends Error {
  readonly status: number
  /** On a 429: how long the server says to wait, when it said. */
  readonly retryAfterSeconds?: number

  /** When the server gave several messages, each of them. */
  readonly details?: string[]

  constructor(status: number, message: string, retryAfterSeconds?: number, details?: string[]) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.retryAfterSeconds = retryAfterSeconds
    this.details = details
  }
}

/** What to tell someone the backend's rate limit turned away, or null when the failure is anything else. */
export function tooManyAttemptsMessage(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 429) return null
  if (error.retryAfterSeconds === undefined) return 'Too many attempts. Wait a few minutes, then try again.'
  const minutes = Math.max(1, Math.ceil(error.retryAfterSeconds / 60))
  return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
}

export type Query = Record<string, string | number | undefined>

/** The envelope every backend list is wrapped in. */
export type Page<T> = { data: T[]; page: number; pageSize: number; total: number; totalPages: number }

export type Api = {
  get<T>(path: string, query?: Query): Promise<T>
  post<T>(path: string, body: unknown, query?: Query): Promise<T>
  patch<T>(path: string, body: unknown): Promise<T>
  put<T>(path: string, body: unknown, query?: Query): Promise<T>
  delete(path: string): Promise<void>
  /** Every row of a paginated list: reads page 1, then the remaining pages, and joins them. */
  fetchAll<T>(path: string, query?: Query): Promise<T[]>
}

type Options = {
  getSessionId: () => string | null
  /** Called on any 401 with the session id that request sent: that session is no longer valid. */
  onUnauthorized: (sessionId: string | null) => void
  baseUrl?: string
}

/** The backend answers errors as `{ message }`, where message is text or a list of texts. */
async function messageOf(response: Response) {
  try {
    const { message } = await response.json()
    if (Array.isArray(message)) return { text: message.join(', '), details: message.map(String) }
    return { text: String(message ?? response.statusText) }
  } catch {
    return { text: response.statusText || `Request failed (${response.status})` }
  }
}

/** The `Retry-After` header as seconds, or undefined when it is missing or not a number. */
function retryAfterSeconds(response: Response) {
  const seconds = Number(response.headers.get('retry-after'))
  return response.headers.has('retry-after') && Number.isFinite(seconds) ? seconds : undefined
}

export function createApi({ getSessionId, onUnauthorized, baseUrl = '/api' }: Options): Api {
  async function request<T>(method: string, path: string, body?: unknown, query?: Query): Promise<T> {
    const url = new URL(`${baseUrl}${path}`, window.location.origin)
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value))
    }
    const headers: Record<string, string> = {}
    const sessionId = getSessionId()
    if (sessionId) headers['x-session-id'] = sessionId
    if (body !== undefined) headers['content-type'] = 'application/json'

    let response: Response
    try {
      response = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    } catch {
      throw new ApiError(0, 'Could not reach the server')
    }
    if (response.status === 401) onUnauthorized(sessionId)
    if (!response.ok) {
      const { text, details } = await messageOf(response)
      throw new ApiError(response.status, text, retryAfterSeconds(response), details)
    }
    if (response.status === 204) return undefined as T
    return response.json()
  }

  const get = <T>(path: string, query?: Query) => request<T>('GET', path, undefined, query)

  return {
    get,
    post: (path, body, query) => request('POST', path, body, query),
    patch: (path, body) => request('PATCH', path, body),
    put: (path, body, query) => request('PUT', path, body, query),
    delete: (path) => request('DELETE', path),
    async fetchAll<T>(path: string, query?: Query) {
      const first = await get<Page<T>>(path, { ...query, page: 1 })
      const rest = await Promise.all(
        Array.from({ length: Math.max(first.totalPages - 1, 0) }, (_, i) => get<Page<T>>(path, { ...query, page: i + 2 })),
      )
      return [first, ...rest].flatMap((page) => page.data)
    },
  }
}
