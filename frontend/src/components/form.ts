import { useState } from 'react'

export type Errors<T> = Partial<Record<keyof T, string>>

/** Form state: values, per-field errors, and a setter per field that clears that field's error. */
export function useForm<T extends Record<string, string>>(initial: T) {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Errors<T>>({})

  const set = <K extends keyof T>(key: K) => (value: string) => {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }
  return { values, setValues, errors, setErrors, set }
}

/** "<Label> is required." for each blank field. */
export function requiredErrors<T extends Record<string, string>>(values: T, labels: Partial<Record<keyof T, string>>): Errors<T> {
  const errors: Errors<T> = {}
  for (const key of Object.keys(labels) as (keyof T)[]) {
    if (!values[key].trim()) errors[key] = `${labels[key]} is required.`
  }
  return errors
}

export const hasErrors = (errors: object) => Object.values(errors).some(Boolean)

/** Whether the text, spaces aside, looks like an email address. */
export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim())

/** Whether the text, spaces aside, is an amount or percentage of zero or more with at most two decimals, as the API takes them. */
export const isAmount = (text: string) => /^\d+(\.\d{1,2})?$/.test(text.trim())

/** The same fields with the spaces around each value taken off, for sending. */
export const trimmed = <T extends Record<string, string>>(fields: Partial<T>) =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, (value as string).trim()])) as Partial<T>

/** Only the fields whose value differs from where the form started, for a PATCH. */
export function changedFields<T extends Record<string, string>>(values: T, initial: T): Partial<T> {
  return Object.fromEntries(Object.entries(values).filter(([key, value]) => value.trim() !== initial[key].trim())) as Partial<T>
}
