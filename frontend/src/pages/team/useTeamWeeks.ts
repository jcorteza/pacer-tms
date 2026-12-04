import { useEffect, useState } from 'react'
import { getScheduleWeek, listScheduleWarehouses } from '../../api/schedule.ts'
import type { ScheduleWeek } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { todayIn, weekStartOf } from '../schedule/dates.ts'

/**
 * This week at each of the manager's warehouses, by that warehouse's date. `weeks` is empty until they all
 * arrive; nothing is requested unless `wanted`.
 */
export function useTeamWeeks(wanted: boolean) {
  const { api } = useAuth()
  const [weeks, setWeeks] = useState<ScheduleWeek[]>([])
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!wanted) return
    let current = true
    const now = new Date()
    listScheduleWarehouses(api)
      .then((warehouses) =>
        Promise.all(warehouses.map((w) => getScheduleWeek(api, w.id, weekStartOf(todayIn(w.timezone, now))))),
      )
      .then(
        (next) => current && setWeeks(next),
        () => current && setFailed(true),
      )
    return () => {
      current = false
    }
  }, [api, wanted])

  return { weeks, failed }
}
