import { type StopProblem, type StopValues } from './stops.ts'
import { TextField } from '../../components/fields.tsx'
import { Icon } from '../../components/Icon.tsx'

type Props = { stops: StopValues[]; errors: StopProblem[]; canEdit: boolean; onChange: (stops: StopValues[]) => void }

/** The route as an ordered list of stops, each with a label and coordinates. */
export function StopsEditor({ stops, errors, canEdit, onChange }: Props) {
  const change = (index: number, over: Partial<StopValues>) => onChange(stops.map((stop, n) => (n === index ? { ...stop, ...over } : stop)))

  return (
    <section className="modal-section" aria-label="Route stops">
      <h3>Route stops</h3>
      {stops.length === 0 && <p className="caption">No stops yet.</p>}
      {stops.map((stop, index) => (
        <div className="row stop-line" key={index}>
          <TextField label={`Stop ${index + 1} label`} value={stop.label} error={errors[index]?.label} onChange={(label) => change(index, { label })} />
          <TextField
            label={`Stop ${index + 1} latitude`}
            inputMode="decimal"
            value={stop.latitude}
            error={errors[index]?.latitude}
            onChange={(latitude) => change(index, { latitude })}
          />
          <TextField
            label={`Stop ${index + 1} longitude`}
            inputMode="decimal"
            value={stop.longitude}
            error={errors[index]?.longitude}
            onChange={(longitude) => change(index, { longitude })}
          />
          {canEdit && (
            <button type="button" className="btn-secondary" aria-label={`Remove stop ${index + 1}`} onClick={() => onChange(stops.filter((_, n) => n !== index))}>
              Remove
            </button>
          )}
        </div>
      ))}
      {canEdit && (
        <div>
          <button type="button" className="btn-secondary" onClick={() => onChange([...stops, { label: '', latitude: '', longitude: '' }])}>
            <Icon name="plus" size={18} />
            Add stop
          </button>
        </div>
      )}
    </section>
  )
}
