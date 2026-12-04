import { useEffect, useState } from 'react'
import { getScheduleWeek, listScheduleWarehouses } from '../../api/schedule.ts'
import type { ScheduleWarehouse, ScheduleWeek } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'

/** The warehouses the manager may schedule; null until they arrive. */
export function useScheduleWarehouses() {
  const { api } = useAuth()
  const [warehouses, setWarehouses] = useState<ScheduleWarehouse[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    listScheduleWarehouses(api).then(
      (next) => current && setWarehouses(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api])

  return { warehouses, failed }
}

/** The chosen week. `data` is null while it loads, so one week is never shown under another's dates. */
export function useScheduleWeek(warehouseId: number | undefined, weekStart: string | undefined) {
  const { api } = useAuth()
  const [result, setResult] = useState<{ key: string; data: ScheduleWeek | null } | null>(null)
  const key = `${warehouseId} ${weekStart}`

  useEffect(() => {
    if (warehouseId === undefined || weekStart === undefined) return
    let current = true
    getScheduleWeek(api, warehouseId, weekStart).then(
      (data) => current && setResult({ key, data }),
      () => current && setResult({ key, data: null }),
    )
    return () => {
      current = false
    }
  }, [api, warehouseId, weekStart, key])

  const settled = result?.key === key ? result : null
  /** Takes the week the server returned from a save. */
  const replace = (data: ScheduleWeek) => setResult({ key, data })
  return { data: settled?.data ?? null, failed: settled !== null && settled.data === null, replace }
}
