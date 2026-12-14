import { useEffect, useState } from 'react'
import { ApiError } from '../../api/client.ts'
import { listCarriers } from '../../api/carriers.ts'
import { listClients } from '../../api/clients.ts'
import { createDocument, updateDocument } from '../../api/documents.ts'
import type { Carrier, Client, DocumentRow, DocumentStatus, DocumentType } from '../../api/types.ts'
import { isDemoMode } from '../../auth/demo.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { FileField, SelectField, TextAreaField, TextField } from '../../components/fields.tsx'
import { Modal } from '../../components/Modal.tsx'
import { RecordLink } from '../../components/RecordLink.tsx'
import { shipmentPath } from '../../components/paths.ts'
import { shipmentLabel } from '../carriers/describe.ts'
import { changesTo, FILE_TYPES, type Errors, optionsOf, ownerOf, validate, valuesOf, type Values } from './form.ts'
import { STATUS_OPTIONS, TYPE_OPTIONS } from './labels.ts'

type Props = {
  /** Left out, the dialog adds a document. */
  document?: DocumentRow
  readOnly: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}

export function DocumentDialog({ document, readOnly, onClose, onSaved }: Props) {
  const { api } = useAuth()
  const initial = valuesOf(document)
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Errors>({})
  const [companies, setCompanies] = useState<{ carriers: Carrier[]; clients: Client[] }>({ carriers: [], clients: [] })
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const owner = ownerOf(values.type)
  const demo = isDemoMode()

  useEffect(() => {
    let current = true
    Promise.all([listCarriers(api), listClients(api)]).then(
      ([carriers, clients]) => current && setCompanies({ carriers, clients }),
      () => current && setFailure('Could not load the carriers and clients.'),
    )
    return () => {
      current = false
    }
  }, [api])

  const setValue = <K extends keyof Values>(key: K, value: Values[K], clears?: keyof Errors) => {
    setValues((current) => ({ ...current, [key]: value }))
    if (clears) setErrors((current) => ({ ...current, [clears]: undefined }))
  }

  const submit = async () => {
    const found = validate(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    setFailure(null)
    try {
      const changes = changesTo(values, initial)
      if (!document) await createDocument(api, { ...changes, type: values.type as DocumentType, status: values.status })
      else if (Object.keys(changes).length > 0) await updateDocument(api, document.id, changes)
      await onSaved()
    } catch (error) {
      setFailure(error instanceof ApiError && error.status === 0 ? 'Could not reach the server.' : 'Could not save the document. Try again.')
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={document?.code ?? 'Add document'}
      caption={document ? 'Document' : undefined}
      submitLabel={readOnly ? undefined : document ? 'Save changes' : 'Add document'}
      busy={busy}
      error={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <fieldset className="modal-fields" disabled={readOnly}>
        <section className="modal-section">
          <h3>Document</h3>
          {document && <TextField label="Document ID" value={document.code} onChange={() => {}} disabled hint="Assigned by the system." />}
          <SelectField
            label="Type"
            required={!readOnly}
            placeholder={document ? undefined : 'Select type'}
            options={TYPE_OPTIONS}
            value={values.type}
            error={errors.type}
            onChange={(type) => {
              setValue('type', type as DocumentType, 'type')
              setErrors((current) => ({ ...current, company: undefined }))
            }}
          />
          {owner === 'carrier' && (
            <SelectField
              label="Carrier"
              required={!readOnly}
              placeholder="Select carrier"
              options={optionsOf(companies.carriers)}
              value={values.carrierId}
              error={errors.company}
              onChange={(id) => setValue('carrierId', id, 'company')}
            />
          )}
          {owner === 'client' && (
            <SelectField
              label="Client"
              required={!readOnly}
              placeholder="Select client"
              options={optionsOf(companies.clients)}
              value={values.clientId}
              error={errors.company}
              onChange={(id) => setValue('clientId', id, 'company')}
            />
          )}
          {document && (
            <div className="field">
              <span className="label">Shipment</span>
              <span>
                {document.orderId && document.shipmentId ? (
                  <RecordLink to={shipmentPath(document.shipmentId)}>{shipmentLabel({ orderId: document.orderId, id: document.shipmentId })}</RecordLink>
                ) : (
                  'None'
                )}
              </span>
              <span className="hint">Only some document types belong to a shipment.</span>
            </div>
          )}
        </section>
        <section className="modal-section">
          <h3>File</h3>
          {demo ? (
            <p className="caption">Files aren’t available in the demo.</p>
          ) : (
            <FileField
              label="File"
              accept={`.pdf,.png,.jpg,.jpeg,${FILE_TYPES.join(',')}`}
              note="PDF, PNG or JPG, up to 20 MB. Files aren’t stored yet: only the file’s name and type are saved."
              error={errors.file}
              onChange={(file) => setValue('file', file, 'file')}
            />
          )}
        </section>
        <section className="modal-section titled-field">
          <h3>Status</h3>
          <SelectField
            label="Status"
            options={STATUS_OPTIONS}
            value={values.status}
            onChange={(status) => setValue('status', status as DocumentStatus)}
          />
        </section>
        <section className="modal-section titled-field">
          <h3>Notes</h3>
          <TextAreaField label="Notes" value={values.notes} onChange={(notes) => setValue('notes', notes)} />
        </section>
      </fieldset>
    </Modal>
  )
}

