/** A row as the backend returns it, and a body as the frontend sends it. */
export type Body = Record<string, unknown>

export type Site = {
  id: number
  code: string
  name: string
  address: string
  city: string
  state: string
  zip: string
  phone: string
  managerId: string
  timezone: string
}

export type Building = {
  id: number
  code: string
  warehouseId: number
  name: string
  type: 'storage' | 'transport'
}

export type Client = { id: string; name: string }

export type Item = {
  id: number
  clientId: string
  sku: string
  name: string
  weightLbs: string
  lengthIn: string
  widthIn: string
  heightIn: string
  cost: string
}

export type ItemLocation = {
  id: number
  code: string
  buildingId: number
  itemId: number | null
  description: string | null
}

export type Reportee = {
  id: string
  firstName: string
  lastName: string
  title: string
  email: string
  phone: string | null
  location: string
  roles: string[]
}

export type ScheduleWarehouse = { id: number; name: string; timezone: string }

export type CurrentStatus = 'on_shift' | 'training' | 'lunch' | 'break' | 'off'

export type StaffMember = { id: string; firstName: string; lastName: string; title: string; currentStatus: CurrentStatus }

export type Shift = { id: number; userId: string; startsAt: string; endsAt: string }

/** Whole days, both included. */
export type TimeOff = { userId: string; type: 'vacation' | 'sick' | 'leave'; startDate: string; endDate: string }

export type ScheduleWeek = {
  warehouse: ScheduleWarehouse
  weekStart: string
  staff: StaffMember[]
  shifts: Shift[]
  timeOff: TimeOff[]
}
