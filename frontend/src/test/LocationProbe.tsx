import { useLayoutEffect } from 'react'
import { useLocation, type Location } from 'react-router'

/** Reports the address the app is on, each time it changes. */
export function LocationProbe({ onChange }: { onChange: (next: Location) => void }) {
  const current = useLocation()
  useLayoutEffect(() => onChange(current), [current, onChange])
  return null
}
