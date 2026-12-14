import { useState } from 'react'
import { createShippingAddress } from '../../api/shipping-addresses.ts'
import type { ShippingAddress } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { SelectField, TextField } from '../../components/fields.tsx'
import { Message } from '../../components/Message.tsx'
import { hasErrors, requiredErrors, useForm } from '../../components/form.ts'
import { STATES } from '../configuration/states.ts'

const LABELS = { address: 'Address', city: 'City', state: 'State', zip: 'ZIP code' }

type Props = { clientId: string; onSaved: (address: ShippingAddress) => void }

/** A new shipping address for the client, saved on the spot so it can be chosen for the order. */
export function AddressForm({ clientId, onSaved }: Props) {
  const { api } = useAuth()
  const { values, errors, setErrors, set } = useForm({ nickname: '', address: '', city: '', state: '', zip: '' })
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const save = async () => {
    const found = requiredErrors(values, LABELS)
    if (!found.zip && !/^\d{5}$/.test(values.zip.trim())) found.zip = 'Enter a 5-digit ZIP code.'
    setErrors(found)
    if (hasErrors(found)) return
    setBusy(true)
    setFailure(null)
    try {
      const nickname = values.nickname.trim()
      onSaved(
        await createShippingAddress(api, {
          clientId,
          nickname: nickname || null,
          address: values.address.trim(),
          city: values.city.trim(),
          state: values.state,
          zip: values.zip.trim(),
        }),
      )
    } catch {
      setFailure('Could not save the address. Try again.')
      setBusy(false)
    }
  }

  return (
    <div className="address-form">
      <TextField label="Nickname" optional value={values.nickname} onChange={set('nickname')} />
      <TextField label="Address" required value={values.address} onChange={set('address')} error={errors.address} />
      <div className="row">
        <TextField label="City" required value={values.city} onChange={set('city')} error={errors.city} />
        <SelectField label="State" required placeholder="Select state" options={STATES} value={values.state} onChange={set('state')} error={errors.state} />
        <TextField label="ZIP code" required inputMode="numeric" value={values.zip} onChange={set('zip')} error={errors.zip} />
      </div>
      {failure && <Message tone="alert">{failure}</Message>}
      <div>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => void save()}>
          Save address
        </button>
      </div>
    </div>
  )
}
