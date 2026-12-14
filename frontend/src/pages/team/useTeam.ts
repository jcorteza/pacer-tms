import { useEffect, useState } from 'react'
import { listTeam } from '../../api/team.ts'
import type { Reportee } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'

/** Loads the signed-in manager's reportees; `reportees` is null until they arrive. */
export function useTeam() {
  const { api } = useAuth()
  const [reportees, setReportees] = useState<Reportee[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    listTeam(api).then(
      (next) => {
        if (current) setReportees(next)
      },
      () => {
        if (current) setFailed(true)
      },
    )
    return () => {
      current = false
    }
  }, [api])

  return { reportees, failed }
}
