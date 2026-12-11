import { useState } from 'react'
import { planShipments } from '../../api/shipments.ts'
import type { CarrierMode, UnplannedOrder } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { SelectField, TextField } from '../../components/fields.tsx'
import { unitsLabel } from '../../components/format.ts'
import { Modal } from '../../components/Modal.tsx'
import { MODES } from '../carriers/form.ts'
import { destinationLabel } from '../orders/labels.ts'

type Line = { itemId: number; count: string; mode: CarrierMode }

const MODE_OPTIONS = MODES.map((mode) => ({ value: mode, label: mode }))

/** One shipment of everything still to ship, per item, to start from. */
const suggestedPlan = (order: UnplannedOrder): Line[] =>
  order.lines.map((line) => ({ itemId: line.itemId, count: String(line.remaining), mode: 'Road FTL' }))

const isCount = (text: string) => /^[1-9]\d*$/.test(text.trim())

/** What is wrong with a plan, by line (a count that isn't a number) and by item (counts that don't add up). */
function problems(order: UnplannedOrder, lines: Line[]) {
  const byLine: Record<number, string> = {}
  const byItem: Record<number, string> = {}
  lines.forEach((line, index) => {
    if (line.count.trim() && !isCount(line.count)) byLine[index] = 'Enter a whole number of 1 or more.'
  })
  for (const item of order.lines) {
    const total = lines.filter((line) => line.itemId === item.itemId && isCount(line.count)).reduce((sum, line) => sum + Number(line.count), 0)
    if (total !== item.remaining) byItem[item.itemId] = `Counts for ${item.name} must add up to ${item.remaining} (${total} so far).`
  }
  return { byLine, byItem, any: Object.keys(byLine).length + Object.keys(byItem).length > 0 }
}

type Props = { order: UnplannedOrder; onClose: () => void; onPlanned: () => Promise<void> }

/** Splits an order's items into shipments: a line for each, which can be split by count and given a mode. */
export function PlanDialog({ order, onClose, onPlanned }: Props) {
  const { api } = useAuth()
  const [lines, setLines] = useState(() => suggestedPlan(order))
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const found = problems(order, lines)

  const change = (index: number, over: Partial<Line>) => setLines((current) => current.map((line, n) => (n === index ? { ...line, ...over } : line)))
  /** A new, empty line right after the item's last one, in the same mode. */
  const split = (itemId: number) =>
    setLines((current) => {
      const last = current.map((line) => line.itemId).lastIndexOf(itemId)
      const added: Line = { itemId, count: '', mode: current[last].mode }
      return [...current.slice(0, last + 1), added, ...current.slice(last + 1)]
    })
  const remove = (index: number) => setLines((current) => current.filter((_, n) => n !== index))

  const submit = async () => {
    setShown(true)
    if (found.any) return
    setBusy(true)
    setFailure(null)
    try {
      const shipments = lines.filter((line) => isCount(line.count)).map((line) => ({ itemId: line.itemId, itemCount: Number(line.count), mode: line.mode }))
      await planShipments(api, order.orderId, shipments)
      await onPlanned()
    } catch {
      setFailure('Could not plan the shipments. Try again.')
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={`Plan shipments for ${order.code}`}
      caption={`${order.client} · ${destinationLabel(order.destination)}`}
      submitLabel="Create shipments"
      footnote="Counts for an item must add up to what is left."
      busy={busy}
      error={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      {order.lines.map((item) => {
        const mine = lines.map((line, index) => ({ line, index })).filter(({ line }) => line.itemId === item.itemId)
        return (
          <section key={item.itemId} className="modal-section" aria-label={item.name}>
            <h3>{item.name}</h3>
            {item.description && <p>{item.description}</p>}
            <p className="caption">{`${unitsLabel(item.remaining, item.container)} left to ship`}</p>
            <p className="caption">{item.location ? `Now at ${item.location.warehouse.name} · ${item.location.building.name} · ${item.location.code}` : 'Location not set'}</p>
            <p className="caption">{`Route: ${item.location?.warehouse.name ?? 'Location not set'} → ${destinationLabel(order.destination)}`}</p>
            {mine.map(({ line, index }) => (
              // Numbered across the whole order: the lines are kept grouped by item, so their place is their number.
              <fieldset className="plan-shipment" key={index} aria-label={`${item.name}, shipment ${index + 1}`}>
                <legend>{`Shipment ${index + 1}`}</legend>
                <div className="plan-line">
                  <TextField
                    label="Count"
                    inputMode="numeric"
                    value={line.count}
                    error={shown ? found.byLine[index] : undefined}
                    onChange={(count) => change(index, { count })}
                  />
                  <SelectField label="Mode" options={MODE_OPTIONS} value={line.mode} onChange={(mode) => change(index, { mode: mode as CarrierMode })} />
                  {mine.length > 1 && (
                    <button type="button" className="btn-secondary" aria-label={`Remove ${item.name}, shipment ${index + 1}`} onClick={() => remove(index)}>
                      Remove
                    </button>
                  )}
                </div>
              </fieldset>
            ))}
            {shown && found.byItem[item.itemId] && <p className="error">{found.byItem[item.itemId]}</p>}
            <div>
              <button type="button" className="btn-secondary" onClick={() => split(item.itemId)}>
                Split into more shipments
              </button>
            </div>
          </section>
        )
      })}
    </Modal>
  )
}
