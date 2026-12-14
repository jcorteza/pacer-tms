/** Which invoices to list, beyond what the tiles filter by. */
export type Filters = { direction: string; company: string }
export const NO_FILTERS: Filters = { direction: '', company: '' }
