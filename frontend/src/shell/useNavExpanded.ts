import { useState } from 'react'

const KEY = 'pacer.navExpanded'

/** Whether the nav rail is expanded, remembered between visits. It starts collapsed. */
export function useNavExpanded() {
  const [expanded, setExpanded] = useState(() => localStorage.getItem(KEY) === 'true')

  const toggle = () => {
    localStorage.setItem(KEY, String(!expanded))
    setExpanded(!expanded)
  }
  return [expanded, toggle] as const
}
