import { useState } from 'react'
import { ApiError } from '../../api/client.ts'
import { createClient, updateClient } from '../../api/clients.ts'
import type { Client } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { SelectField, TextAreaField, TextField } from '../../components/fields.tsx'
import { hasErrors, useForm } from '../../components/form.ts'
import { Modal } from '../../components/Modal.tsx'
import { STATES } from '../configuration/states.ts'
import { ActivitySection } from './ActivitySection.tsx'
import { changesTo, isRequired, LABELS, toClient, validate, valuesOf, type Values } from './form.ts'

type Props = {
  /** Left out, the dialog adds a client. */
  client?: Client
  readOnly: boolean
  onClose: () => void
  /** Told which client was added or changed. */
  onSaved: (client: Client) => Promise<void>
}

export function ClientDialog({ client, readOnly, onClose, onSaved }: Props) {
  const { api } = useAuth()
  const initial = valuesOf(client)
  const { values, errors, setErrors, set } = useForm(initial)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const submit = async () => {
    const found = validate(values)
    setErrors(found)
    if (hasErrors(found)) return
    setBusy(true)
    setFailure(null)
    try {
      let saved = client
      if (client) {
        const changes = changesTo(values, initial)
        if (Object.keys(changes).length > 0) saved = await updateClient(api, client.id, changes)
      } else {
        saved = await createClient(api, toClient(values))
      }
      await onSaved(saved!)
    } catch (error) {
      // The only conflict a client can have is its name.
      if (error instanceof ApiError && error.status === 409) setErrors({ name: error.message })
      else setFailure('Could not save the client. Try again.')
      setBusy(false)
    }
  }

  const field = (key: keyof Values) => ({
    label: LABELS[key],
    required: !readOnly && isRequired(key),
    value: values[key],
    onChange: set(key),
    error: errors[key],
  })

  return (
    <Modal
      wide
      title={client?.name ?? 'Add client'}
      caption={client && 'Client'}
      submitLabel={readOnly ? undefined : client ? 'Save changes' : 'Add client'}
      footnote="Changes apply when you save."
      busy={busy}
      error={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      {client && <ActivitySection clientId={client.id} />}
      <fieldset className="modal-fields" disabled={readOnly}>
        <section className="modal-section">
          <h3>Company</h3>
          <TextField {...field('name')} />
          <TextField {...field('address')} />
          <div className="row">
            <TextField {...field('city')} />
            <SelectField {...field('state')} placeholder="Select state" options={STATES} />
            <TextField {...field('zip')} inputMode="numeric" />
          </div>
        </section>
        <section className="modal-section">
          <h3>Contact</h3>
          <div className="row">
            <TextField {...field('contactName')} />
            <TextField {...field('contactEmail')} type="email" />
            <TextField {...field('contactPhone')} type="tel" />
          </div>
        </section>
        <section className="modal-section">
          <h3>Billing</h3>
          <p className="caption">If left blank, the contact person above is used.</p>
          <div className="row">
            <TextField {...field('billingName')} />
            <TextField {...field('billingEmail')} type="email" />
            <TextField {...field('billingPhone')} type="tel" />
          </div>
        </section>
        <section className="modal-section titled-field">
          <h3>Notes</h3>
          <TextAreaField {...field('notes')} />
        </section>
      </fieldset>
    </Modal>
  )
}
