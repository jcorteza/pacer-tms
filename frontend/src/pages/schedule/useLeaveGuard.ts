import { useCallback, useEffect, useRef } from 'react'
import { useBlocker } from 'react-router'

/**
 * Asks before unsaved changes are lost. Navigation in the app is held for the caller to confirm; refresh and
 * closing the tab get the browser's own prompt. Call `release` before leaving on purpose.
 */
export function useLeaveGuard(hasChanges: boolean) {
  const released = useRef(false)
  const blocker = useBlocker(
    useCallback(() => hasChanges && !released.current, [hasChanges]),
  )

  useEffect(() => {
    if (!hasChanges) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasChanges])

  const release = () => {
    released.current = true
  }
  return { blocker, release }
}
