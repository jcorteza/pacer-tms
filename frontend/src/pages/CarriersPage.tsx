import { useCallback, useEffect, useState } from 'react'
import { listCarriers } from '../api/carriers.ts'
import type { Carrier } from '../api/types.ts'
import { CARRIER_ROLES, CARRIER_WRITERS, hasAnyRole } from '../auth/roles.ts'
import { useAuth } from '../auth/useAuth.ts'
import { Message } from '../components/Message.tsx'
import { NoAccess } from '../components/NoAccess.tsx'
import { CarrierDialog } from './carriers/CarrierDialog.tsx'
import { CarrierTable } from './carriers/CarrierTable.tsx'

/** The carriers Larkspur Freight ships with. */
export function CarriersPage() {
  const { session } = useAuth()

  if (!hasAnyRole(session!.user, CARRIER_ROLES)) return <NoAccess title="Carriers" />
  return <Carriers canWrite={hasAnyRole(session!.user, CARRIER_WRITERS)} />
}

/** Preferred carriers first, then by name. */
const inOrder = (a: Carrier, b: Carrier) => Number(b.preferred) - Number(a.preferred) || a.name.localeCompare(b.name)

/** Its own component so carriers are only requested for users who can see them. */
function Carriers({ canWrite }: { canWrite: boolean }) {
  const { api } = useAuth()
  const [carriers, setCarriers] = useState<Carrier[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [openId, setOpenId] = useState<number | null>(null)
  const open = carriers?.find((carrier) => carrier.id === openId)

  const load = useCallback(
    () =>
      listCarriers(api).then(
        (next) => setCarriers(next.toSorted(inOrder)),
        () => setFailed(true),
      ),
    [api],
  )

  useEffect(() => {
    void load()
  }, [load])

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Carriers</h1>
        <div className="page-intro">
          Carriers Larkspur Freight has shipped with. Select a carrier to see its details{canWrite && ' or edit them'}.
        </div>
      </div>
      {failed && <Message tone="alert">Could not load the carriers. Refresh the page to try again.</Message>}
      {carriers && <CarrierTable carriers={carriers} onOpen={(carrier) => setOpenId(carrier.id)} />}
      {open && <CarrierDialog carrier={open} canWrite={canWrite} onClose={() => setOpenId(null)} onSaved={load} />}
    </>
  )
}
