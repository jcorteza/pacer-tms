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

export type Contact = { name: string; email: string; phone: string }

export type Client = {
  id: string
  name: string
  address: string
  city: string
  state: string
  zip: string
  /** The accounting contact; null means the contact person is used. */
  billingContact: Contact | null
  /** The contact person. */
  shippingContact: Contact
  notes: string | null
}

export type NewClient = Omit<Client, 'id'>

export type DocumentType =
  | 'bill of lading'
  | 'proof of delivery'
  | 'carrier insurance'
  | 'shipping label'
  | 'packing list'
  | 'custom paperwork'
export type DocumentStatus = 'requested' | 'on file' | 'flagged' | 'blocked'

export type DocumentRow = {
  id: number
  /** Its readable ID, e.g. "BOL-13". */
  code: string
  type: DocumentType
  status: DocumentStatus
  company: string | null
  companyKind: 'carrier' | 'client'
  carrierId: number | null
  clientId: string | null
  orderId: number | null
  shipmentId: number | null
  /** Where the file is stored; null when there is none. */
  url: string | null
  notes: string | null
  createdAt: string
}

export type DocumentCounts = { requested: number; flagged: number; blocked: number }

/** All the browser sends of a file for now: its name and type. */
export type DocumentFile = { name: string; type: string }

export type DocumentChanges = {
  type?: DocumentType
  status?: DocumentStatus
  carrierId?: number
  clientId?: string
  notes?: string | null
  file?: DocumentFile
}

export type OrderStatus = 'open' | 'in progress' | 'closed' | 'fulfilled' | 'flagged'

/** One of a client's saved addresses. */
export type ShippingAddress = {
  id: string
  clientId: string
  nickname: string | null
  address: string
  city: string
  state: string
  zip: string
}

export type OrderRow = {
  id: number
  /** Its readable number, e.g. "ORD-12". */
  code: string
  clientId: string
  client: string
  clientReference: string | null
  deliveryAddressId: string
  destination: Omit<ShippingAddress, 'clientId'>
  /** Moments, shown in the viewer's time zone. */
  requestedDeliveryAt: string
  estimatedDeliveryAt: string | null
  status: OrderStatus
  shipmentsShipped: number
  shipmentsTotal: number
  notes: string | null
  /** When it became fulfilled; empty until then. */
  fulfilledAt: string | null
  createdAt: string
}

export type OrderLine = { itemId: number; sku: string; name: string; quantity: number; weightLbs: string }
export type OrderShipment = { id: number; number: string; name: string; quantity: number; status: string }
export type OrderDetails = OrderRow & { items: OrderLine[]; shipments: OrderShipment[] }

export type NewOrder = {
  clientId: string
  deliveryAddressId: string
  requestedDeliveryAt: string
  clientReference?: string
  items: { itemId: number; quantity: number }[]
}

export type OrderChanges = {
  status?: OrderStatus
  notes?: string | null
  clientReference?: string | null
  requestedDeliveryAt?: string
  estimatedDeliveryAt?: string | null
  /** Why, for the audit log only. */
  reason?: string
}

export type CarrierMode =
  | 'Road FTL'
  | 'Road LTL'
  | 'Reefer'
  | 'Drayage'
  | 'Rail intermodal'
  | 'Ocean FCL'
  | 'Ocean LCL'
  | 'Air'
export type ServiceLevel =
  | 'Standard'
  | 'Expedited'
  | 'Same-day'
  | 'Threshold'
  | 'White glove'
  | 'Deferred'
  | 'Express'
  | 'Express direct'
export type RateUnit = 'mile' | 'container' | 'kg' | 'cwt' | 'move'

export type Carrier = {
  id: number
  name: string
  /** Who to write to about invoices: all three or none, and without them the contact person is used. */
  accountingContactName: string | null
  accountingContactEmail: string | null
  accountingContactPhone: string | null
  scac: string | null
  contactName: string
  contactEmail: string
  contactPhone: string
  fmcsaNumber: string
  fmcsaType: 'usdot' | 'mc'
  preferred: boolean
  modes: CarrierMode[]
  serviceLevels: ServiceLevel[]
  routes: string[]
  /** Decimal amounts, e.g. "2.35". */
  rate: string | null
  rateUnit: RateUnit | null
  minimumCharge: string | null
  notes: string | null
  /** Its shipments not yet delivered. */
  activeShipments: number
  lastShipment: { id: number; orderId: number; sentAt: string } | null
}

export type CarrierChanges = Partial<Omit<Carrier, 'id' | 'activeShipments' | 'lastShipment'>>

export type ClientActivity = {
  openOrders: number
  openInvoices: number
  /** A decimal amount, e.g. "160.25". */
  outstanding: string
  latestOrder: { id: number; createdAt: string } | null
}

export type Item = {
  id: number
  clientId: string
  sku: string
  name: string
  /** What one unit ships in; its weight and size include it. */
  container: Container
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
  /** Null for the corporate office. */
  warehouseId: number | null
  roles: string[]
}

export type ScheduleWarehouse = { id: number; name: string; timezone: string }

export type CurrentStatus = 'on_shift' | 'training' | 'lunch' | 'break' | 'off'

export type StaffMember = { id: string; firstName: string; lastName: string; title: string; currentStatus: CurrentStatus }

export type PresetId = 'early' | 'mid' | 'late'

/** `preset` is what the shift started from; its hours may since have been adjusted, with a logged reason. */
export type Shift = {
  id: number
  userId: string
  preset: PresetId
  startsAt: string
  endsAt: string
  adjustReason?: string | null
}

export type TimeOffType = 'vacation' | 'sick' | 'leave'

/** Whole days, both included. */
export type TimeOff = { userId: string; type: TimeOffType; startDate: string; endDate: string }

export type ScheduleWeek = {
  warehouse: ScheduleWarehouse
  weekStart: string
  staff: StaffMember[]
  shifts: Shift[]
  timeOff: TimeOff[]
}

type ShiftHours = { startsAt: string; endsAt: string; reason?: string; allowLongShift?: boolean }

/** One save of a week, applied all or nothing. */
export type SaveChanges = {
  create: (ShiftHours & { userId: string; preset: PresetId; copiedFrom?: number })[]
  update: (ShiftHours & { id: number })[]
  delete: number[]
}

export type Container = 'box' | 'crate' | 'pallet' | 'alone'
export type ShipmentStatus = 'pending' | 'incoming' | 'in transit' | 'arrived' | 'delayed' | 'flagged' | 'delivered'

export type ShipmentRow = {
  id: number
  /** Its readable number, e.g. "ORD-12-34". */
  code: string
  orderId: number
  orderCode: string
  status: ShipmentStatus
  mode: CarrierMode
  container: Container
  itemCount: number
  /** Pounds, to the cent. */
  weight: string
  item: { id: number; sku: string; name: string; description: string | null }
  carrier: { id: number; name: string; contactName: string; contactPhone: string } | null
  pickup: { id: number; code: string; name: string } | null
  destination: Omit<ShippingAddress, 'clientId'>
  /** A moment, shown in the viewer's time zone. */
  estimatedDeliveryAt: string | null
  carrierInvoiceId: number | null
}

export type RouteStop = { label: string; latitude: number; longitude: number }
export type ShipmentDetails = ShipmentRow & {
  client: string
  notes: string | null
  stops: (RouteStop & { position: number })[]
  carrierInvoice: { id: number; invoiceNumber: string } | null
  /** The invoices of the shipment's carrier, which it may be linked to. */
  invoiceOptions: { id: number; invoiceNumber: string }[]
}

export type ShipmentChanges = {
  status?: ShipmentStatus
  mode?: CarrierMode
  carrierId?: number | null
  pickupWarehouseId?: number | null
  estimatedDeliveryAt?: string | null
  carrierInvoiceId?: number | null
  notes?: string | null
  /** Why, for the audit log only. Needed to take a delivered shipment back to being active. */
  reason?: string
}

export type ShipmentCounts = { delayed: number; flagged: number }

export type UnplannedLine = {
  itemId: number
  sku: string
  name: string
  description: string | null
  container: Container
  ordered: number
  planned: number
  remaining: number
  weight: string
  /** Where the item is stored now, which is where its route starts. */
  location: { code: string; building: { id: number; code: string; name: string }; warehouse: { id: number; code: string; name: string } } | null
}
export type UnplannedOrder = {
  orderId: number
  code: string
  client: string
  destination: Omit<ShippingAddress, 'clientId'>
  requestedDeliveryAt: string
  lines: UnplannedLine[]
}

export type PlannedShipment = { itemId: number; itemCount: number; mode: CarrierMode }

export type OutgoingStatus = 'drafted' | 'finalized' | 'sent' | 'blocked' | 'flagged' | 'partial payment received' | 'disputed' | 'paid'
export type IncomingStatus = 'unprocessed' | 'blocked' | 'flagged' | 'validated' | 'disputed' | 'paid'

/** What an invoice on the list points at: an order for a client's invoice, the shipments a carrier's invoice bills. */
export type FinancialReference = { kind: 'order' | 'shipment'; id: number; code: string }

export type FinancialRow = {
  /** Unique across both kinds, whose ids are counted separately. */
  key: string
  kind: 'outgoing' | 'incoming'
  id: number
  number: string
  company: string
  reference: FinancialReference[]
  status: OutgoingStatus | IncomingStatus
  /** When it was made, or for a carrier's invoice received. A moment. */
  date: string
  /** A moment, shown as a date in the viewer's time zone. */
  deadline: string
  /** What is due: with adjustments and any late fee for a client's invoice. */
  amount: string
  overdue: boolean
}

export type FinancialCounts = { blocked: number; flagged: number; disputed: number; overdue: number }

export type BillableOrder = { id: number; code: string; client: string; carrierCost: string; amount: string }

export type AccountingContact = { name: string; email: string; phone: string; source: 'accounting' | 'contact person' }
export type Adjustment = { id: number; kind: 'charge' | 'discount'; description: string; amount: string }
export type CommunicationChannel = 'Email' | 'Phone' | 'In person'
export type Communication = { id: number; channel: CommunicationChannel; occurredAt: string; description: string; by: string }

/** A client's invoice in full, as `GET /invoices/:id` returns it. */
export type OutgoingInvoice = {
  kind: 'outgoing'
  id: number
  number: string
  status: OutgoingStatus
  client: { id: string; name: string }
  order: { id: number; code: string }
  accountingContact: AccountingContact
  /** What the carriers charged for the order, when that can be worked out. */
  carrierCost: string | null
  markupPercent: string
  amount: string
  adjustments: Adjustment[]
  adjustmentsTotal: string
  adjustedTotal: string
  lateFee: { months: number; percent: string; amount: string } | null
  totalDue: string
  createdAt: string
  deadline: string
  sentAt: string | null
  paidAt: string | null
  /** Why it has the status it has. */
  notes: string | null
  overdue: boolean
  communications: Communication[]
}

/** A carrier's invoice in full, as `GET /carrier-invoices/:id` returns it. */
export type IncomingInvoice = {
  kind: 'incoming'
  id: number
  invoiceNumber: string
  status: IncomingStatus
  carrier: { id: number; name: string }
  accountingContact: AccountingContact
  amount: string
  receivedAt: string
  deadline: string
  url: string | null
  /** Why it has the status it has. */
  notes: string | null
  overdue: boolean
  shipments: { id: number; code: string }[]
}

export type InvoiceChanges = { status?: OutgoingStatus; deadline?: string; notes?: string | null }
export type CarrierInvoiceChanges = { status?: IncomingStatus; amount?: number; deadline?: string; notes?: string | null; reason?: string }
export type NewCarrierInvoice = { carrierId: number; invoiceNumber: string; amount: number; deadline: string }
export type NewAdjustment = { kind: 'charge' | 'discount'; description: string; amount: number }
export type NewCommunication = { channel: CommunicationChannel; occurredAt: string; description: string }

export type BillingSettings = { markupPercent: string; lateFeeMonthlyPercent: string }
export type BillingChanges = { markupPercent?: number; lateFeeMonthlyPercent?: number }
