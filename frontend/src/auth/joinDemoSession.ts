import type { Api } from '../api/client.ts'
import { startDemoSession } from '../api/sessions.ts'
import { loadSession, saveSession } from './session.ts'

/**
 * Returns the demo session every tab shares, starting one only if there is none.
 * Starting one resets the demo data and ends the previous session, so tabs must not each start their own.
 */
export function joinDemoSession(api: Api) {
  const join = async () => {
    const shared = loadSession()
    if (shared) return shared
    const started = await startDemoSession(api)
    saveSession(started) // before the lock is released, so the next tab in line finds it
    return started
  }
  // The lock makes tabs opening together take turns. Browsers only provide it on HTTPS and localhost.
  return navigator.locks ? navigator.locks.request('pacer.demo-sign-in', join) : join()
}
