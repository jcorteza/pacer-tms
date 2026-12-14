import { useEffect, useState } from 'react'
import { getScheduleWeek } from '../../api/schedule.ts'
import type { ScheduleWeek } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { weeksInReach } from './draft.ts'

/**
 * Loads the other weeks copies can reach, plus `source` (a week to copy from) if given, and hands them to
 * `onLoad`, which must be stable between renders. Until then `loaded` is false.
 */
export function useReachableWeeks(
  warehouseId: number,
  weekStart: string,
  today: string,
  onLoad: (weeks: ScheduleWeek[]) => void,
  source?: string,
) {
  const { api } = useAuth()
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    const wanted = [...weeksInReach(weekStart, today), ...(source ? [source] : [])]
    Promise.all(wanted.map((week) => getScheduleWeek(api, warehouseId, week))).then(
      (weeks) => {
        if (!current) return
        onLoad(weeks)
        setLoaded(true)
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, warehouseId, weekStart, today, onLoad, source])

  return { loaded, failed }
}
