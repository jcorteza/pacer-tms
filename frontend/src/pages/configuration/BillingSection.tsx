import { useEffect, useState } from 'react'
import { getBillingSettings, updateBillingSettings } from '../../api/financials.ts'
import type { BillingChanges, BillingSettings } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { TextField } from '../../components/fields.tsx'
import { isAmount } from '../../components/form.ts'
import { Message } from '../../components/Message.tsx'

type Values = { markupPercent: string; lateFeeMonthlyPercent: string }
type Errors = Partial<Record<keyof Values, string>>

const LABELS: Record<keyof Values, string> = { markupPercent: 'Markup (%)', lateFeeMonthlyPercent: 'Late fee per month (%)' }

/** What is wrong with a percentage typed in, or nothing. */
function check(text: string) {
  const value = text.trim()
  if (!value || !Number.isFinite(Number(value)) || Number(value) < 0) return 'Enter a percentage of zero or more.'
  if (!isAmount(value)) return 'Enter a percentage with at most two decimals.'
  return undefined
}

/** The company's billing rules: the markup on carrier cost, and the late fee a month. Accounting Management changes them. */
export function BillingSection({ canEdit }: { canEdit: boolean }) {
  const { api } = useAuth()
  const [saved, setSaved] = useState<BillingSettings | null>(null)
  const [values, setValues] = useState<Values | null>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    let current = true
    getBillingSettings(api).then(
      (next) => {
        if (!current) return
        setSaved(next)
        setValues({ markupPercent: next.markupPercent, lateFeeMonthlyPercent: next.lateFeeMonthlyPercent })
      },
      () => current && setLoadFailed(true),
    )
    return () => {
      current = false
    }
  }, [api])

  const change = (key: keyof Values) => (value: string) => {
    setValues((current) => current && { ...current, [key]: value })
    setErrors((current) => ({ ...current, [key]: undefined }))
    setConfirmed(false)
  }

  const save = async () => {
    if (!values || !saved) return
    const found: Errors = { markupPercent: check(values.markupPercent), lateFeeMonthlyPercent: check(values.lateFeeMonthlyPercent) }
    setErrors(found)
    if (found.markupPercent || found.lateFeeMonthlyPercent) return
    const changes: BillingChanges = {}
    for (const key of ['markupPercent', 'lateFeeMonthlyPercent'] as const) {
      if (Number(values[key]) !== Number(saved[key])) changes[key] = Number(values[key])
    }
    setBusy(true)
    setFailure(null)
    try {
      const next = Object.keys(changes).length > 0 ? await updateBillingSettings(api, changes) : saved
      setSaved(next)
      setValues({ markupPercent: next.markupPercent, lateFeeMonthlyPercent: next.lateFeeMonthlyPercent })
      setConfirmed(true)
    } catch {
      setFailure('Could not save the billing settings. Try again.')
    }
    setBusy(false)
  }

  return (
    <section className="card" id="billing" aria-labelledby="billing-heading">
      <div className="card-head">
        <div>
          <h2 id="billing-heading">Billing</h2>
          <div className="caption">What client invoices are made from, and what lateness costs.</div>
        </div>
      </div>
      <div className="card-body">
        {loadFailed && <Message tone="alert">Could not load the billing settings. Refresh the page to try again.</Message>}
        {values && (
          <form
            className="billing-form"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <fieldset className="modal-fields" disabled={!canEdit}>
              <div className="row">
                {(Object.keys(LABELS) as (keyof Values)[]).map((key) => (
                  <TextField key={key} label={LABELS[key]} inputMode="decimal" value={values[key]} error={errors[key]} onChange={change(key)} />
                ))}
              </div>
            </fieldset>
            <p className="caption">A new markup applies to invoices made after it is saved. Invoices already made keep theirs.</p>
            {canEdit && (
              <div className="billing-actions">
                <button className="btn" type="submit" disabled={busy}>
                  Save billing settings
                </button>
                {confirmed && <span className="caption">Saved.</span>}
              </div>
            )}
            {failure && <Message tone="alert">{failure}</Message>}
          </form>
        )}
      </div>
    </section>
  )
}
