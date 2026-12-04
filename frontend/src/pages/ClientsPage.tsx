import { useCallback, useEffect, useState } from 'react'
import { listClients } from '../api/clients.ts'
import type { Client } from '../api/types.ts'
import { CLIENT_ROLES, CLIENT_WRITERS, hasAnyRole } from '../auth/roles.ts'
import { useAuth } from '../auth/useAuth.ts'
import { Icon } from '../components/Icon.tsx'
import { Message } from '../components/Message.tsx'
import { NoAccess } from '../components/NoAccess.tsx'
import { ClientDialog } from './clients/ClientDialog.tsx'

/** The companies Larkspur Freight ships for. */
export function ClientsPage() {
  const { session } = useAuth()

  if (!hasAnyRole(session!.user, CLIENT_ROLES)) return <NoAccess title="Clients" />
  return <Clients canWrite={hasAnyRole(session!.user, CLIENT_WRITERS)} />
}

const byName = (a: Client, b: Client) => a.name.localeCompare(b.name)

/** Its own component so clients are only requested for users who can see them. */
function Clients({ canWrite }: { canWrite: boolean }) {
  const { api } = useAuth()
  const [clients, setClients] = useState<Client[] | null>(null)
  const [failed, setFailed] = useState(false)
  // `true` is the Add dialog; a client is that client's dialog.
  const [dialog, setDialog] = useState<true | Client | null>(null)
  const close = () => setDialog(null)

  const load = useCallback(
    () =>
      listClients(api).then(
        (next) => setClients(next.toSorted(byName)),
        () => setFailed(true),
      ),
    [api],
  )

  useEffect(() => {
    void load()
  }, [load])

  return (
    <>
      <div className="page-header page-header-split">
        <div>
          <h1 className="page-title">Clients</h1>
          <div className="page-intro">Companies Larkspur Freight ships for. Select a client to see more information or edit it.</div>
        </div>
        {canWrite && (
          <button className="btn" type="button" onClick={() => setDialog(true)}>
            <Icon name="plus" size={18} />
            Add client
          </button>
        )}
      </div>
      {failed && <Message tone="alert">Could not load the clients. Refresh the page to try again.</Message>}
      {clients && (
        <section className="card table-card" aria-label="All clients">
          <div className="card-head">
            <h2>All clients</h2>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Contact person</th>
                  <th>Contact email</th>
                  <th>Contact phone</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((client) => (
                  // The name's button gives keyboards and screen readers the same action as a click on the row.
                  <tr key={client.id} className="clickable" onClick={() => setDialog(client)}>
                    <td>
                      <button type="button" className="row-btn">
                        {client.name}
                      </button>
                    </td>
                    <td>{client.shippingContact.name}</td>
                    <td>{client.shippingContact.email}</td>
                    <td className="num">{client.shippingContact.phone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {clients.length === 0 ? (
            <div className="empty">{canWrite ? 'No clients yet. Add a client to get started.' : 'No clients yet.'}</div>
          ) : (
            <div className="table-foot caption">
              Showing {clients.length} of {clients.length} {clients.length === 1 ? 'client' : 'clients'}
            </div>
          )}
        </section>
      )}
      {dialog && (
        <ClientDialog
          client={dialog === true ? undefined : dialog}
          readOnly={!canWrite}
          onClose={close}
          onSaved={async () => {
            await load()
            close()
          }}
        />
      )}
    </>
  )
}
