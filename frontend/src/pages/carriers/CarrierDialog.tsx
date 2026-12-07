import { useState } from 'react'
import { updateCarrier } from '../../api/carriers.ts'
import type { Carrier } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { hasErrors } from '../../components/form.ts'
import { Modal } from '../../components/Modal.tsx'
import { CarrierDetails } from './CarrierDetails.tsx'
import { CarrierForm } from './CarrierForm.tsx'
import { fmcsaLabel } from './describe.ts'
import { type CarrierErrors, changesTo, validate, valuesOf, type Values } from './form.ts'

type Props = { carrier: Carrier; canWrite: boolean; onClose: () => void; onSaved: () => Promise<void> }

/** Opens in view mode; Edit switches to the form, and saving or cancelling switches back. */
export function CarrierDialog({ carrier, canWrite, onClose, onSaved }: Props) {
  const { api } = useAuth()
  const [values, setValues] = useState<Values | null>(null)
  const [errors, setErrors] = useState<CarrierErrors>({})
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const showDetails = () => {
    setValues(null)
    setErrors({})
    setFailure(null)
    setBusy(false)
  }

  const change = <K extends keyof Values>(key: K, value: Values[K]) => {
    setValues((current) => ({ ...current!, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined, ...(key === 'routes' && { blankRoutes: undefined }) }))
  }

  const submit = async () => {
    const found = validate(values!)
    setErrors(found)
    if (hasErrors(found)) return
    setBusy(true)
    setFailure(null)
    try {
      const changes = changesTo(values!, valuesOf(carrier))
      if (Object.keys(changes).length > 0) {
        await updateCarrier(api, carrier.id, changes)
        await onSaved()
      }
      showDetails()
    } catch {
      setFailure('Could not save the carrier. Try again.')
      setBusy(false)
    }
  }

  const editing = values !== null
  const caption = [carrier.scac && `SCAC ${carrier.scac}`, fmcsaLabel(carrier)].filter(Boolean).join(' · ')

  return (
    <Modal
      // A fresh dialog for each mode, so focus lands inside it.
      key={editing ? 'edit' : 'view'}
      wide
      title={carrier.name}
      caption={caption}
      submitLabel={editing ? 'Save changes' : undefined}
      footnote="Changes apply when you save."
      busy={busy}
      error={failure}
      onSubmit={() => void submit()}
      // In view mode there's nothing to cancel, so Escape closes.
      onCancel={editing ? showDetails : onClose}
      onClose={onClose}
    >
      {values ? (
        <CarrierForm values={values} errors={errors} onChange={change} />
      ) : (
        <CarrierDetails
          carrier={carrier}
          onEdit={canWrite ? () => setValues(valuesOf(carrier)) : undefined}
        />
      )}
    </Modal>
  )
}
