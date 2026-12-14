import { useId } from 'react'
import { Icon } from './Icon.tsx'

type FieldBase = {
  label: string
  value: string
  onChange: (value: string) => void
  required?: boolean
  /** Shown as "(optional)" after the label. */
  optional?: boolean
  error?: string
  hint?: string
}

const labelText = ({ label, required, optional }: Pick<FieldBase, 'label' | 'required' | 'optional'>) =>
  required ? `${label} (required)` : optional ? `${label} (optional)` : label

/** Points the input at whichever of its hint and error are showing. */
const describedBy = (id: string, { hint, error }: Pick<FieldBase, 'hint' | 'error'>) =>
  [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined

/** A labelled text input with its hint and error wired up for screen readers. */
export function TextField({
  type = 'text',
  inputMode,
  autoComplete,
  disabled,
  ...field
}: FieldBase & { type?: string; inputMode?: 'numeric' | 'decimal'; autoComplete?: string; disabled?: boolean }) {
  const id = useId()
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {labelText(field)}
      </label>
      <input
        className="input"
        id={id}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        disabled={disabled}
        required={field.required}
        value={field.value}
        aria-invalid={field.error ? true : undefined}
        aria-describedby={describedBy(id, field)}
        onChange={(event) => field.onChange(event.target.value)}
      />
      {field.hint && (
        <span className="hint" id={`${id}-hint`}>
          {field.hint}
        </span>
      )}
      <FieldError id={`${id}-error`} error={field.error} />
    </div>
  )
}

/**
 * A field's error: an icon beside the words, so the message never relies on the border or colour alone. On its own,
 * it is for an error about several fields together.
 */
export function FieldError({ id, error }: { id?: string; error?: string }) {
  if (!error) return null
  return (
    <span className="error" id={id}>
      <Icon name="xcircle" size={16} />
      {error}
    </span>
  )
}

export type Option = { value: string; label: string }

/** A labelled drop-down; `placeholder` adds an empty first choice such as "Select site". */
export function SelectField({ options, placeholder, ...field }: FieldBase & { options: Option[]; placeholder?: string }) {
  const id = useId()
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {labelText(field)}
      </label>
      <div className="select">
        <select
          className="input"
          id={id}
          required={field.required}
          value={field.value}
          aria-invalid={field.error ? true : undefined}
          aria-describedby={describedBy(id, field)}
          onChange={(event) => field.onChange(event.target.value)}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Icon name="chevron" size={18} />
      </div>
      {field.hint && (
        <span className="hint" id={`${id}-hint`}>
          {field.hint}
        </span>
      )}
      <FieldError id={`${id}-error`} error={field.error} />
    </div>
  )
}

/** A labelled multi-line text box. */
export function TextAreaField(field: FieldBase) {
  const id = useId()
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {labelText(field)}
      </label>
      <textarea
        className="input"
        id={id}
        rows={3}
        value={field.value}
        aria-describedby={describedBy(id, field)}
        onChange={(event) => field.onChange(event.target.value)}
      />
      {field.hint && (
        <span className="hint" id={`${id}-hint`}>
          {field.hint}
        </span>
      )}
      <FieldError id={`${id}-error`} error={field.error} />
    </div>
  )
}

/** A labelled amount in dollars. */
export function MoneyField(field: FieldBase) {
  const id = useId()
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {labelText(field)}
      </label>
      <div className="money">
        <span aria-hidden="true">$</span>
        <input
          className="input"
          id={id}
          inputMode="decimal"
          value={field.value}
          aria-invalid={field.error ? true : undefined}
          aria-describedby={describedBy(id, field)}
          onChange={(event) => field.onChange(event.target.value)}
        />
      </div>
      <FieldError id={`${id}-error`} error={field.error} />
    </div>
  )
}

/** A labelled file picker. `note` says something about the file without being read out as an error. */
export function FileField({
  accept,
  note,
  onChange,
  ...field
}: Omit<FieldBase, 'value' | 'onChange'> & { accept: string; note?: string; onChange: (file: File | null) => void }) {
  const id = useId()
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {labelText(field)}
      </label>
      <input
        className="input"
        id={id}
        type="file"
        accept={accept}
        aria-invalid={field.error ? true : undefined}
        aria-describedby={field.error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
      />
      {note && <span className="hint">{note}</span>}
      <FieldError id={`${id}-error`} error={field.error} />
    </div>
  )
}
