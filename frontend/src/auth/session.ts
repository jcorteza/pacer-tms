export type User = {
  id: string
  firstName: string
  lastName: string
  email: string
  roles: string[]
}

export type Session = {
  id: string
  userId?: string
  /** True for a session started by demo mode, whose user is the seeded Demo User. */
  isDemoUser: boolean
  expiresAt: string
  user: User
}

export const SESSION_KEY = 'pacer.session'

/*
 * A real sign-in is kept in sessionStorage: it belongs to one tab and ends when the tab closes, which matters
 * on shared screens. A demo session is kept in localStorage, so every tab shares it.
 */
const readStored = () => sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(SESSION_KEY)

export function saveSession(session: Session) {
  const [store, other] = session.isDemoUser ? [localStorage, sessionStorage] : [sessionStorage, localStorage]
  other.removeItem(SESSION_KEY)
  store.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearSession() {
  sessionStorage.removeItem(SESSION_KEY)
  localStorage.removeItem(SESSION_KEY)
}

/** The stored session as-is, without checking its expiry; what the API client sends. */
export function peekSession(): Session | null {
  try {
    return JSON.parse(readStored() ?? 'null') as Session | null
  } catch {
    return null
  }
}

/** The remembered session, or null if there is none, it is unreadable, or it has expired. */
export function loadSession(): Session | null {
  const raw = readStored()
  if (!raw) return null
  try {
    const session = JSON.parse(raw) as Session
    if (new Date(session.expiresAt).getTime() > Date.now()) return session
  } catch {
    // fall through: an unreadable entry is treated as no session
  }
  clearSession()
  return null
}

/** "Dana W." for the header. */
export const shortName = ({ firstName, lastName }: User) => `${firstName} ${lastName.charAt(0)}.`
