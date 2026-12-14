import { useEffect, useState } from 'react'
import { getClientActivity } from '../../api/clients.ts'
import type { ClientActivity } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { dateLabel, moneyLabel } from '../../components/format.ts'
import { RecordLink } from '../../components/RecordLink.tsx'
import { orderPath } from '../../components/paths.ts'

const Stat = ({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) => (
  <div className="stat">
    <span className="caption">{label}</span>
    <span className="stat-value">{value}</span>
    {note && <span className="caption">{note}</span>}
  </div>
)

/** A client's open orders and invoices, and their latest order. */
export function ActivitySection({ clientId }: { clientId: string }) {
  const { api } = useAuth()
  const [activity, setActivity] = useState<ClientActivity | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    getClientActivity(api, clientId).then(
      (next) => current && setActivity(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, clientId])

  const latest = activity?.latestOrder

  return (
    <section className="modal-section modal-section-subtle" aria-label="Activity">
      <h3>Activity</h3>
      {failed && <p className="caption">Could not load activity.</p>}
      {activity && (
        <div className="stats">
          <Stat label="Open orders" value={activity.openOrders} />
          <Stat label="Open invoices" value={activity.openInvoices} />
          <Stat label="Outstanding" value={moneyLabel(activity.outstanding)} />
          <Stat
            label="Latest order"
            value={latest ? <RecordLink to={orderPath(latest.id)}>{`ORD-${latest.id}`}</RecordLink> : 'None'}
            note={latest ? dateLabel(latest.createdAt) : undefined}
          />
        </div>
      )}
    </section>
  )
}
