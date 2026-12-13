import { useEffect, useState } from 'react'
import { createInvoice, getBillingSettings, listBillableOrders } from '../../api/financials.ts'
import type { BillableOrder, BillingSettings } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { SelectField } from '../../components/fields.tsx'
import { moneyLabel } from '../../components/format.ts'
import { Modal } from '../../components/Modal.tsx'

type Props = { onClose: () => void; onSaved: () => Promise<void> }

/** Makes an invoice for an order that carriers have billed, showing how its amount is worked out. */
export function NewInvoiceDialog({ onClose, onSaved }: Props) {
  const { api } = useAuth()
  const [orders, setOrders] = useState<BillableOrder[] | null>(null)
  const [settings, setSettings] = useState<BillingSettings | null>(null)
  const [orderId, setOrderId] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    Promise.all([listBillableOrders(api), getBillingSettings(api)]).then(
      ([billable, billing]) => {
        if (!current) return
        setOrders(billable)
        setSettings(billing)
      },
      () => current && setFailure('Could not load the orders. Try again.'),
    )
    return () => {
      current = false
    }
  }, [api])

  const chosen = orders?.find((order) => String(order.id) === orderId)

  const submit = async () => {
    if (!orderId) return setError('Order is required.')
    setBusy(true)
    setFailure(null)
    try {
      await createInvoice(api, Number(orderId))
      await onSaved()
    } catch {
      setFailure('Could not create the invoice. Try again.')
      setBusy(false)
    }
  }

  return (
    <Modal
      title="New client invoice"
      caption="Its amount is the carriers’ cost for the order, plus the company’s markup."
      submitLabel="Create invoice"
      submitDisabled={orders?.length === 0}
      busy={busy}
      error={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      {orders?.length === 0 ? (
        <p>No orders are ready to bill. An order needs a carrier invoice on its shipments first.</p>
      ) : (
        <SelectField
          label="Order"
          required
          placeholder="Select order"
          options={(orders ?? []).map((order) => ({ value: String(order.id), label: `${order.code} · ${order.client} · ${moneyLabel(order.amount)}` }))}
          value={orderId}
          error={error}
          onChange={(next) => {
            setOrderId(next)
            setError(undefined)
          }}
        />
      )}
      {chosen && settings && (
        <>
          <dl className="amounts">
            <dt>Carrier cost</dt>
            <dd>{moneyLabel(chosen.carrierCost)}</dd>
            <dt>Markup</dt>
            <dd>{Number(settings.markupPercent)}%</dd>
            <dt>Invoice amount</dt>
            <dd>
              <strong>{moneyLabel(chosen.amount)}</strong>
            </dd>
          </dl>
          <p className="caption">Due in 30 days</p>
        </>
      )}
    </Modal>
  )
}
