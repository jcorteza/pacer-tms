import { ChipGroup } from '../../components/ChipGroup.tsx'
import { MoneyField, SelectField, TextAreaField, TextField } from '../../components/fields.tsx'
import { Icon } from '../../components/Icon.tsx'
import { type CarrierErrors, MODES, RATE_UNIT_OPTIONS, SERVICE_LEVELS, type Values } from './form.ts'
import { PreferredState } from './PreferredState.tsx'

type Props = { values: Values; errors: CarrierErrors; onChange: <K extends keyof Values>(key: K, value: Values[K]) => void }

/** Edit mode. Nothing is saved until the dialog's Save button. */
export function CarrierForm({ values, errors, onChange }: Props) {
  const text = (
    key:
      | 'contactName'
      | 'contactEmail'
      | 'contactPhone'
      | 'accountingContactName'
      | 'accountingContactEmail'
      | 'accountingContactPhone'
      | 'rate'
      | 'rateUnit'
      | 'minimumCharge'
      | 'notes',
  ) => ({
    value: values[key],
    onChange: (value: string) => onChange(key, value),
    error: errors[key],
  })
  const setRoute = (index: number, route: string) => onChange('routes', values.routes.map((r, i) => (i === index ? route : r)))

  return (
    <>
      <div className="modal-section modal-section-subtle preferred-bar">
        {values.preferred && <PreferredState />}
        <button type="button" className="btn-secondary" onClick={() => onChange('preferred', !values.preferred)}>
          {values.preferred ? 'Unmark as preferred' : 'Mark as preferred'}
        </button>
      </div>
      <section className="modal-section">
        <h3>Contact</h3>
        <div className="row">
          <TextField label="Contact name" required {...text('contactName')} />
          <TextField label="Email" required type="email" {...text('contactEmail')} />
          <TextField label="Phone" required type="tel" {...text('contactPhone')} />
        </div>
      </section>
      <section className="modal-section">
        <h3>Accounting contact</h3>
        <p className="caption">Who invoices are written to. All three fields or none; without them the contact person is used.</p>
        <div className="row">
          <TextField label="Accounting contact name" optional {...text('accountingContactName')} />
          <TextField label="Accounting contact email" optional type="email" {...text('accountingContactEmail')} />
          <TextField label="Accounting contact phone" optional type="tel" {...text('accountingContactPhone')} />
        </div>
      </section>
      <section className="modal-section">
        <h3>Modes</h3>
        <ChipGroup label="Modes" options={MODES} chosen={values.modes} onChange={(modes) => onChange('modes', modes)} />
      </section>
      <section className="modal-section">
        <h3>Service levels</h3>
        <ChipGroup
          label="Service levels"
          options={SERVICE_LEVELS}
          chosen={values.serviceLevels}
          onChange={(levels) => onChange('serviceLevels', levels)}
        />
      </section>
      <section className="modal-section">
        <h3>Routes covered</h3>
        {values.routes.map((route, i) => (
          // The list has no ids, and rows are only added at the end or removed.
          <div key={i} className="row route-row">
            <TextField
              label={`Route ${i + 1}`}
              value={route}
              onChange={(value) => setRoute(i, value)}
              error={errors.blankRoutes?.includes(i) ? 'Enter the route or remove it.' : undefined}
            />
            <button
              type="button"
              className="icon-btn"
              aria-label={`Remove route ${i + 1}`}
              onClick={() => onChange('routes', values.routes.filter((_, other) => other !== i))}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        ))}
        <div>
          <button type="button" className="btn-secondary" onClick={() => onChange('routes', [...values.routes, ''])}>
            <Icon name="plus" size={18} />
            Add route
          </button>
        </div>
      </section>
      <section className="modal-section">
        <h3>Basic pricing</h3>
        <div className="row">
          <MoneyField label="Rate" {...text('rate')} />
          <SelectField label="Per" placeholder="Not set" options={RATE_UNIT_OPTIONS} {...text('rateUnit')} />
          <MoneyField label="Minimum charge" {...text('minimumCharge')} />
        </div>
      </section>
      <section className="modal-section titled-field">
        <h3>Notes</h3>
        <TextAreaField label="Notes" {...text('notes')} />
      </section>
    </>
  )
}
