import { useState } from 'react'
import { addCommunication } from '../../api/financials.ts'
import type { CommunicationChannel, OutgoingInvoice } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { SelectField, TextAreaField, TextField } from '../../components/fields.tsx'
import { dateLabel, fromInputValue, toInputValue } from '../../components/format.ts'
import { Icon } from '../../components/Icon.tsx'
import { Message } from '../../components/Message.tsx'
import { CHANNELS } from './labels.ts'

type Props = { details: OutgoingInvoice; canWrite: boolean; onDetails: (details: OutgoingInvoice) => void }

/** What was said to whom about the invoice, newest first, and for Accounting a way to log more. */
export function CommunicationsSection({ details, canWrite, onDetails }: Props) {
  const { api } = useAuth()
  const [channel, setChannel] = useState<CommunicationChannel>('Email')
  const [when, setWhen] = useState(() => toInputValue(new Date().toISOString()))
  const [description, setDescription] = useState('')
  const [descriptionError, setDescriptionError] = useState<string | undefined>()
  const [failure, setFailure] = useState<string | null>(null)

  const log = async () => {
    if (!description.trim()) return setDescriptionError('Description is required.')
    setFailure(null)
    try {
      onDetails(await addCommunication(api, details.id, { channel, occurredAt: fromInputValue(when), description: description.trim() }))
      setDescription('')
      setWhen(toInputValue(new Date().toISOString()))
    } catch {
      setFailure('Could not log the communication. Try again.')
    }
  }

  return (
    <section className="modal-section" aria-label="Communication log">
      <h3>Communication log</h3>
      {details.communications.length === 0 ? (
        <p className="caption">Nothing has been logged yet.</p>
      ) : (
        <ul className="log">
          {details.communications.map((entry) => (
            <li key={entry.id}>
              <div className="log-head">
                <strong>{entry.channel}</strong>
                <span className="caption">
                  {dateLabel(entry.occurredAt)} · {entry.by}
                </span>
              </div>
              <div>{entry.description}</div>
            </li>
          ))}
        </ul>
      )}
      {canWrite && (
        <div className="log-form">
          <div className="row">
            <SelectField label="Channel" options={CHANNELS} value={channel} onChange={(next) => setChannel(next as CommunicationChannel)} />
            <TextField label="When" type="datetime-local" value={when} onChange={setWhen} />
          </div>
          <TextAreaField
            label="Description"
            value={description}
            error={descriptionError}
            onChange={(next) => {
              setDescription(next)
              setDescriptionError(undefined)
            }}
          />
          <div>
            <button type="button" className="btn-secondary" onClick={() => void log()}>
              <Icon name="plus" size={18} />
              Log communication
            </button>
          </div>
          {failure && <Message tone="alert">{failure}</Message>}
        </div>
      )}
    </section>
  )
}
