import { useState } from 'react'
import { addAdjustment, getInvoice, removeAdjustment } from '../../api/financials.ts'
import type { OutgoingInvoice } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { MoneyField, TextField } from '../../components/fields.tsx'
import { isAmount } from '../../components/form.ts'
import { moneyLabel } from '../../components/format.ts'
import { Icon } from '../../components/Icon.tsx'
import { Message } from '../../components/Message.tsx'
import { ToggleButtonGroup } from '../../components/ToggleButtonGroup.tsx'

/** The sign an adjustment adds to the total: a minus sign, not a hyphen, for a discount. */
const signed = (kind: 'charge' | 'discount', amount: string) => `${kind === 'charge' ? '+' : '−'}${moneyLabel(amount)}`

const KINDS = [
  { value: 'charge', label: 'Charge' },
  { value: 'discount', label: 'Discount' },
]

type Errors = { description?: string; amount?: string }

/** What an amount of text means as an adjustment, or why it is not one. */
function checkAmount(text: string): { amount?: number; error?: string } {
  const value = text.trim()
  if (!value || !Number.isFinite(Number(value)) || Number(value) <= 0) return { error: 'Enter an amount above zero.' }
  if (!isAmount(value)) return { error: 'Enter an amount with at most two decimals.' }
  return { amount: Number(value) }
}

type Props = { details: OutgoingInvoice; canWrite: boolean; onDetails: (details: OutgoingInvoice) => void }

/** How the amount is made up: the carrier cost, the markup, adjustments, and once it applies the late fee. */
export function AmountsSection({ details, canWrite, onDetails }: Props) {
  const { api } = useAuth()
  const [kind, setKind] = useState<'charge' | 'discount'>('charge')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [failure, setFailure] = useState<string | null>(null)

  const add = async () => {
    const checked = checkAmount(amount)
    const found: Errors = {
      ...(!description.trim() && { description: 'Adjustment description is required.' }),
      ...(checked.error && { amount: checked.error }),
    }
    setErrors(found)
    if (found.description || found.amount) return
    setFailure(null)
    try {
      onDetails(await addAdjustment(api, details.id, { kind, description: description.trim(), amount: checked.amount! }))
      setDescription('')
      setAmount('')
    } catch {
      setFailure('Could not add the adjustment. Try again.')
    }
  }

  const remove = async (adjustmentId: number) => {
    setFailure(null)
    try {
      await removeAdjustment(api, details.id, adjustmentId)
      onDetails(await getInvoice(api, details.id))
    } catch {
      setFailure('Could not remove the adjustment. Try again.')
    }
  }

  return (
    <section className="modal-section" aria-label="Amounts">
      <h3>Amounts</h3>
      <dl className="amounts">
        <dt>Carrier cost</dt>
        <dd>{details.carrierCost ? moneyLabel(details.carrierCost) : 'Not available'}</dd>
        <dt>Markup</dt>
        <dd>{Number(details.markupPercent)}%</dd>
        <dt>Invoice amount</dt>
        <dd>{moneyLabel(details.amount)}</dd>
      </dl>
      {details.adjustments.length > 0 && (
        <ul className="adjustments">
          {details.adjustments.map((adjustment) => (
            <li key={adjustment.id}>
              <span>{adjustment.description}</span>
              <span className="num">{signed(adjustment.kind, adjustment.amount)}</span>
              {canWrite && (
                <button type="button" className="icon-btn" aria-label={`Remove ${adjustment.description}`} onClick={() => void remove(adjustment.id)}>
                  <Icon name="close" size={18} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <dl className="amounts">
        <dt>Adjusted total</dt>
        <dd>{moneyLabel(details.adjustedTotal)}</dd>
        {details.lateFee && (
          <>
            <dt>{`Late fee (${details.lateFee.months} ${details.lateFee.months === 1 ? 'month' : 'months'} at ${Number(details.lateFee.percent)}%)`}</dt>
            <dd>{moneyLabel(details.lateFee.amount)}</dd>
            <dt>
              <strong>Amount due</strong>
            </dt>
            <dd>
              <strong>{moneyLabel(details.totalDue)}</strong>
            </dd>
          </>
        )}
      </dl>
      {canWrite && (
        <div className="adjustment-form">
          <div className="field">
            <span className="label">Adjustment type</span>
            <ToggleButtonGroup label="Adjustment type" options={KINDS} value={kind} onChange={(next) => setKind(next as 'charge' | 'discount')} />
          </div>
          <div className="row">
            <TextField label="Adjustment description" value={description} error={errors.description} onChange={setDescription} />
            <MoneyField label="Amount" value={amount} error={errors.amount} onChange={setAmount} />
          </div>
          <div>
            <button type="button" className="btn-secondary" onClick={() => void add()}>
              <Icon name="plus" size={18} />
              Add adjustment
            </button>
          </div>
          {failure && <Message tone="alert">{failure}</Message>}
        </div>
      )}
    </section>
  )
}
