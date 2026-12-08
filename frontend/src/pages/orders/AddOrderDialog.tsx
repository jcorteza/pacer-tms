import { useState } from 'react'
import { createOrder } from '../../api/orders.ts'
import type { Client, Item, ShippingAddress } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { SelectField, TextField } from '../../components/fields.tsx'
import { Icon } from '../../components/Icon.tsx'
import { Message } from '../../components/Message.tsx'
import { Modal } from '../../components/Modal.tsx'
import { ClientDialog } from '../clients/ClientDialog.tsx'
import { AddressForm } from './AddressForm.tsx'
import { addressesOf, EMPTY, type Errors, hasErrors, itemsOf, lineWeight, toNewOrder, validate, type Values } from './form.ts'
import { destinationLabel } from './labels.ts'

export type Lookups = { clients: Client[]; addresses: ShippingAddress[]; items: Item[] }

type Props = {
  lookups: Lookups
  /** Whether the user may add clients, so may be offered a new one here. */
  canAddClients: boolean
  onLookupsChange: (change: (current: Lookups) => Lookups) => void
  onClose: () => void
  onSaved: () => Promise<void>
}

export function AddOrderDialog({ lookups, canAddClients, onLookupsChange, onClose, onSaved }: Props) {
  const { api } = useAuth()
  const [values, setValues] = useState<Values>(EMPTY)
  const [errors, setErrors] = useState<Errors>({})
  const [addingAddress, setAddingAddress] = useState(false)
  const [addingClient, setAddingClient] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const addresses = addressesOf(values.clientId, lookups.addresses)
  const items = itemsOf(values.clientId, lookups.items)
  const clearing = (key: keyof Errors) => setErrors((current) => ({ ...current, [key]: undefined }))
  const change = (patch: Partial<Values>) => setValues((current) => ({ ...current, ...patch }))

  const chooseClient = (clientId: string) => {
    // The address and items belong to a client, so a new one starts them again.
    change({ clientId, addressId: '', lines: [] })
    setAddingAddress(false)
    setErrors({})
  }
  const setLine = (index: number, patch: Partial<Values['lines'][number]>) => {
    change({ lines: values.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)) })
    setErrors((current) => ({ ...current, lines: undefined, line: { ...current.line, [index]: undefined } }) as Errors)
  }

  const submit = async () => {
    const found = validate(values)
    setErrors(found)
    if (hasErrors(found)) return
    setBusy(true)
    setFailure(null)
    try {
      await createOrder(api, toNewOrder(values))
      await onSaved()
    } catch {
      setFailure('Could not save the order. Try again.')
      setBusy(false)
    }
  }

  return (
    <>
      <Modal
        wide
        title="Add order"
        caption="For a client that already exists in Pacer TMS."
        submitLabel="Create order"
        footnote="Order number is assigned on save."
        busy={busy}
        error={failure}
        onSubmit={() => void submit()}
        onClose={onClose}
      >
        <section className="modal-section">
          <div className="row">
            <SelectField
              label="Client"
              required
              placeholder="Select client"
              options={lookups.clients.map((c) => ({ value: c.id, label: c.name }))}
              value={values.clientId}
              error={errors.clientId}
              onChange={chooseClient}
            />
            <TextField label="Client reference" optional value={values.clientReference} onChange={(clientReference) => change({ clientReference })} />
          </div>
          {canAddClients && (
            <div>
              <button type="button" className="btn-secondary dashed" onClick={() => setAddingClient(true)}>
                <Icon name="plus" size={16} />
                Create new client instead
              </button>
            </div>
          )}
        </section>
        <section className="modal-section">
          <SelectField
            label="Ship to"
            required
            placeholder="Select address"
            options={addresses.map((a) => ({ value: a.id, label: destinationLabel(a) }))}
            value={values.addressId}
            error={errors.addressId}
            onChange={(addressId) => {
              change({ addressId })
              clearing('addressId')
            }}
          />
          <div>
            <button type="button" className="btn-secondary dashed" disabled={!values.clientId} onClick={() => setAddingAddress(true)}>
              <Icon name="plus" size={16} />
              Add shipping address
            </button>
          </div>
          {addingAddress && (
            <AddressForm
              clientId={values.clientId}
              onSaved={(address) => {
                onLookupsChange((current) => ({ ...current, addresses: [...current.addresses, address] }))
                change({ addressId: address.id })
                clearing('addressId')
                setAddingAddress(false)
              }}
            />
          )}
          <TextField
            label="Requested delivery"
            required
            type="date"
            value={values.requestedDay}
            error={errors.requestedDay}
            onChange={(requestedDay) => {
              change({ requestedDay })
              clearing('requestedDay')
            }}
          />
        </section>
        <section className="modal-section" aria-label="Items">
          <h3>Items</h3>
          {values.lines.map((line, index) => {
            const weight = lineWeight(line, items)
            const number = index + 1
            return (
              <div key={index} className="item-line">
                <SelectField
                  label={`Item ${number}`}
                  required
                  placeholder="Select item"
                  options={items.map((item) => ({ value: String(item.id), label: `${item.sku} · ${item.name}` }))}
                  value={line.itemId}
                  error={errors.line?.[index]?.itemId}
                  onChange={(itemId) => setLine(index, { itemId })}
                />
                <TextField
                  label={`Quantity ${number}`}
                  required
                  inputMode="numeric"
                  value={line.quantity}
                  error={errors.line?.[index]?.quantity}
                  onChange={(quantity) => setLine(index, { quantity })}
                />
                <span className="item-weight num">{weight === null ? '' : `${weight} lb`}</span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove item ${number}`}
                  onClick={() => change({ lines: values.lines.filter((_, i) => i !== index) })}
                >
                  <Icon name="close" size={18} />
                </button>
              </div>
            )
          })}
          {errors.lines && <p className="error-text">{errors.lines}</p>}
          <div>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                change({ lines: [...values.lines, { itemId: '', quantity: '' }] })
                clearing('lines')
              }}
            >
              <Icon name="plus" size={16} />
              Add item
            </button>
          </div>
        </section>
        <Message>Shipments are planned after the order is saved.</Message>
      </Modal>
      {addingClient && (
        <ClientDialog
          readOnly={false}
          onClose={() => setAddingClient(false)}
          onSaved={async (client) => {
            onLookupsChange((current) => ({ ...current, clients: [...current.clients, client] }))
            chooseClient(client.id)
            setAddingClient(false)
          }}
        />
      )}
    </>
  )
}
