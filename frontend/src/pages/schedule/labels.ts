import type { Status } from './availability.ts'

export const STATUS_LABELS: Record<Status, string> = {
  on_shift: 'On shift',
  training: 'Training',
  lunch: 'On lunch',
  break: 'On break',
  off: 'Off',
  vacation: 'On vacation',
  // The schedule doesn't say why someone is out.
  sick: 'Called in',
  leave: 'On leave',
}

/** 8 → "8h", 16.5 → "16.5h" */
export const hoursLabel = (hours: number) => `${Number(hours.toFixed(2))}h`
