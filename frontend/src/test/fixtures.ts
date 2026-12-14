/** Rows shaped like the backend's responses. */

export const dana = {
  id: '6f1c2f0e-8f3b-4d57-9a38-3f1d2f9a0c11',
  firstName: 'Dana',
  lastName: 'Whitfield',
  email: 'dana.whitfield@larkspurfreight.test',
  roles: ['Dispatcher'],
}

export const session = {
  id: '0a7a2c64-3b1f-4c0e-8a55-0d9f3d2b7e10',
  userId: dana.id,
  isDemoUser: false,
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: dana,
}

/** Dana's session, but signed in holding `roles`. The default `session` is a Dispatcher, a non-manager. */
export const sessionWithRoles = (...roles: string[]) => ({ ...session, user: { ...dana, roles } })

export const operationsManagerSession = sessionWithRoles('Operations Management')
export const warehouseManagerSession = sessionWithRoles('Warehouse Management')
export const accountingManagerSession = sessionWithRoles('Accounting Management')

export const demoUser = {
  id: '3b8e5d1a-6c42-4f0b-9d7e-1a2b3c4d5e6f',
  firstName: 'Demo',
  lastName: 'User',
  email: 'demo-3b8e5d1a@larkspurfreight.test',
  roles: [
    'Operations Management',
    'Warehouse Management',
    'Warehouse',
    'Dispatcher',
    'Customer Service',
    'Accounting Operations',
    'Accounting Management',
  ],
}

export const demoSession = {
  id: '9d4c7e22-5a10-4b8f-8c3d-7e6f5a4b3c2d',
  userId: demoUser.id,
  isDemoUser: true,
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: demoUser,
}

export const managers = [
  { id: 'u-priya', firstName: 'Priya', lastName: 'Nair', email: 'priya@larkspurfreight.test', roles: ['Warehouse Management'] },
  { id: 'u-gareth', firstName: 'Gareth', lastName: 'Lindqvist', email: 'gareth@larkspurfreight.test', roles: ['Warehouse Management'] },
]

export const sites = [
  { id: 1, code: 'A1', name: 'Central DC', address: '1200 Industrial Pkwy', city: 'Columbus', state: 'OH', zip: '43228', phone: '614-555-0100', managerId: 'u-priya', timezone: 'America/New_York' },
  { id: 2, code: 'A2', name: 'Northgate Depot', address: '88 Harbor Rd', city: 'Cleveland', state: 'OH', zip: '44113', phone: '216-555-0111', managerId: 'u-gareth', timezone: 'America/New_York' },
]

export const buildings = [
  { id: 1, code: 'A1', warehouseId: 1, name: 'Building A', type: 'storage', building: null, description: null },
  { id: 2, code: 'A2', warehouseId: 1, name: 'Building B', type: 'storage', building: null, description: null },
  { id: 3, code: 'A3', warehouseId: 1, name: 'Building C', type: 'transport', building: null, description: null },
  { id: 4, code: 'A4', warehouseId: 2, name: 'Main building', type: 'storage', building: null, description: null },
]

export const clients = [
  { id: 'c-summit', name: 'Summit Outdoor Supply' },
  { id: 'c-harbor', name: 'Harbor & Pine Furniture' },
]

const dims = { weightLbs: '8.50', lengthIn: '24.00', widthIn: '8.00', heightIn: '8.00', cost: '89.00', stock: 40, description: null }
export const items = [
  { id: 1, clientId: 'c-summit', sku: 'SUM-100', name: 'Alpine 2-Person Tent', container: 'box', ...dims },
  { id: 2, clientId: 'c-summit', sku: 'SUM-101', name: 'Trail Backpack 45L', container: 'box', ...dims },
  { id: 3, clientId: 'c-harbor', sku: 'HAR-100', name: 'Oak Dining Table', container: 'alone', ...dims },
]

/** Item 1 is in Building A, item 2 in Main building, item 3 has none; location 3 is free. */
export const itemLocations = [
  { id: 1, code: 'A1', buildingId: 1, itemId: 1, description: 'Aisle 4 · Rack C · Shelf 2' },
  { id: 2, code: 'A2', buildingId: 4, itemId: 2, description: 'Aisle 2 · Rack F · Shelf 3' },
  { id: 3, code: 'A3', buildingId: 2, itemId: null, description: 'Aisle 1 · Rack A · Shelf 1' },
]

const WAREHOUSE_IDS: Record<string, number> = {
  'Central DC': 1,
  'Northgate Depot': 2,
  'Reno Distribution Center': 1,
  'Salt Lake Cross-Dock': 2,
}

export const reportee = (
  id: string,
  firstName: string,
  lastName: string,
  title: string,
  role: string,
  location: string,
  phone: string | null,
  warehouseId: number | null = WAREHOUSE_IDS[location] ?? null,
) => ({
  id,
  firstName,
  lastName,
  title,
  email: `${firstName}.${lastName}@larkspurfreight.test`.toLowerCase(),
  phone,
  location,
  warehouseId,
  roles: [role],
})

/** Rows as `GET /team` returns them: two warehouse staff and three who are not. */
export const warehouseReportees = [
  reportee('r-aisha', 'Aisha', 'Bello', 'Receiving clerk', 'Warehouse', 'Central DC', '(312) 555-0150'),
  reportee('r-jun', 'Jun', 'Park', 'Dock loader', 'Warehouse', 'Central DC', '(312) 555-0148'),
]
export const operationsReportees = [
  reportee('r-gabriela', 'Gabriela', 'Santos', 'Carrier coordinator', 'Dispatcher', 'Northgate Depot', '(312) 555-0164'),
  reportee('r-ines', 'Ines', 'Moreau', 'Lead dispatcher', 'Dispatcher', 'Central DC', '(312) 555-0161'),
  reportee('r-lucy', 'Lucy', 'Frost', 'Customer support specialist', 'Customer Service', 'Corporate office', null),
]

const person = (name: string, email: string, phone: string) => ({ name, email, phone })

/** Clients as `GET /clients` returns them. */
export const clientRows = [
  {
    id: 'c-maple',
    name: 'Maple & Birch Retail',
    address: '2200 Fairview Parkway',
    city: 'Columbus',
    state: 'OH',
    zip: '43215',
    shippingContact: person('Hannah Lindqvist', 'hannah@maplebirch.test', '(555) 015-2204'),
    billingContact: person('Ray Delgado', 'ap@maplebirch.test', '(555) 015-2290'),
    notes: 'Receiving dock closes at 16:00.',
  },
  {
    id: 'c-harbor',
    name: 'Harbor Street Grocers',
    address: '18 Harbor St',
    city: 'Cleveland',
    state: 'OH',
    zip: '44113',
    shippingContact: person('Victor Almeida', 'victor@harborstreet.test', '(555) 015-3318'),
    billingContact: null,
    notes: null,
  },
]

export const mapleActivity = {
  openOrders: 6,
  openInvoices: 3,
  outstanding: '16780.00',
  latestOrder: { id: 12, createdAt: '2026-11-15T12:00:00.000Z' },
}

/** Carriers as `GET /carriers` returns them. */
export const carrierRows = [
  {
    id: 1,
    name: 'Prairie Rail Freight',
    scac: null,
    contactName: 'Marcus Oyelaran',
    accountingContactName: null as string | null,
    accountingContactEmail: null as string | null,
    accountingContactPhone: null as string | null,
    contactEmail: 'ops@prairierail.test',
    contactPhone: '(555) 014-3320',
    fmcsaNumber: '613902',
    fmcsaType: 'mc',
    preferred: false,
    modes: ['Rail intermodal'],
    serviceLevels: ['Standard'],
    routes: [],
    rate: null,
    rateUnit: null,
    minimumCharge: null,
    notes: null,
    activeShipments: 0,
    lastShipment: null,
  },
  {
    id: 2,
    name: 'Skybridge Air Cargo',
    scac: 'SKBR',
    contactName: 'Elena Marchetti',
    accountingContactName: 'Alicia Brandt' as string | null,
    accountingContactEmail: 'ap@skybridge.test' as string | null,
    accountingContactPhone: '(555) 014-2290' as string | null,
    contactEmail: 'cargo@skybridge.test',
    contactPhone: '(555) 014-5109',
    fmcsaNumber: '3150668',
    fmcsaType: 'usdot',
    preferred: true,
    modes: ['Air', 'Road FTL', 'Road LTL', 'Reefer'],
    serviceLevels: ['Expedited', 'Express'],
    routes: ['ORD to LAX', 'ORD to MIA'],
    rate: '1.85',
    rateUnit: 'kg',
    minimumCharge: '210.00',
    notes: 'Book 24 hours ahead.',
    activeShipments: 3,
    lastShipment: { id: 34, orderId: 12, sentAt: '2026-11-04T12:00:00.000Z' },
  },
]

const documentRow = (id: number, type: string, status: string, company: string, over: Record<string, unknown> = {}) => {
  const prefixes: Record<string, string> = { 'bill of lading': 'BOL', 'shipping label': 'LBL', 'packing list': 'PKL' }
  const carriers = type === 'bill of lading'
  return {
    id,
    code: `${prefixes[type]}-${id}`,
    type,
    status,
    company,
    companyKind: carriers ? 'carrier' : 'client',
    carrierId: carriers ? 2 : null,
    clientId: carriers ? null : 'c-maple',
    orderId: null,
    shipmentId: null,
    url: null as string | null,
    notes: null as string | null,
    createdAt: '2026-11-12T12:00:00.000Z',
    ...over,
  }
}

/** Documents as `GET /documents` returns them. */
export const documentRows = [
  documentRow(13, 'bill of lading', 'on file', 'Skybridge Air Cargo', { url: 'https://files.test/bol-13.pdf', orderId: 12, shipmentId: 34 }),
  documentRow(14, 'shipping label', 'requested', 'Maple & Birch Retail'),
]

const orderRow = (id: number, status: string, over: Record<string, unknown> = {}) => ({
  id,
  code: `ORD-${id}`,
  clientId: 'c-maple',
  client: 'Maple & Birch Retail',
  destination: { id: 'a-14', nickname: 'Store 14' as string | null, address: '1180 Alder St', city: 'Portland', state: 'OR', zip: '97205' },
  // 14:30 in Portland: the next morning, 7:30, for the viewer in Tokyo where these tests run.
  requestedDeliveryAt: '2026-11-19T22:30:00.000Z',
  estimatedDeliveryAt: null as string | null,
  status,
  shipmentsShipped: 0,
  shipmentsTotal: 0,
  notes: null as string | null,
  fulfilledAt: null as string | null,
  createdAt: '2026-11-10T12:00:00.000Z',
  ...over,
})

/** Orders as `GET /orders` returns them: one in progress with an estimate, one flagged with a note, one with nothing planned. */
export const orderRows = [
  orderRow(12, 'in progress', { estimatedDeliveryAt: '2026-11-18T17:00:00.000Z', shipmentsShipped: 2, shipmentsTotal: 3 }),
  orderRow(13, 'flagged', { notes: 'Damaged pallet at the port.' }),
  orderRow(14, 'open', {
    client: 'Harbor Street Grocers',
    clientId: 'c-harbor',
    destination: { id: 'a-h', nickname: null, address: '18 Harbor St', city: 'Cleveland', state: 'OH', zip: '44113' },
  }),
]

/** An order in full, as `GET /orders/:id` returns it. */
export const orderDetails = (row: (typeof orderRows)[number], over: Record<string, unknown> = {}) => ({
  ...row,
  clientReference: 'MHG-PO-77120',
  deliveryAddressId: row.destination.id,
  items: [
    { itemId: 7, sku: 'MHG-2210', name: 'Oak side table', quantity: 24, weightLbs: '312.00' },
    { itemId: 8, sku: 'MHG-0042', name: 'Ceramic planter', quantity: 36, weightLbs: '432.00' },
  ],
  shipments:
    row.shipmentsTotal > 0
      ? [{ id: 34, number: `ORD-${row.id}-34`, name: 'Oak side table', quantity: 24, status: 'in transit' }]
      : [],
  ...over,
})

export const orderAddresses = [
  { id: 'a-14', clientId: 'c-maple', nickname: 'Store 14', address: '1180 Alder St', city: 'Portland', state: 'OR', zip: '97205' },
  { id: 'a-22', clientId: 'c-maple', nickname: null, address: '55 Pine Ave', city: 'Salem', state: 'OR', zip: '97301' },
  { id: 'a-h', clientId: 'c-harbor', nickname: 'Dock', address: '18 Harbor St', city: 'Cleveland', state: 'OH', zip: '44113' },
]

export const orderCatalogue = [
  { id: 7, clientId: 'c-maple', sku: 'MHG-2210', name: 'Oak side table', weightLbs: '13.00' },
  { id: 8, clientId: 'c-maple', sku: 'MHG-0042', name: 'Ceramic planter', weightLbs: '12.00' },
  { id: 9, clientId: 'c-harbor', sku: 'HSG-1', name: 'Salsa case', weightLbs: '22.00' },
]

const shipmentRow = (id: number, status: string, over: Record<string, unknown> = {}) => ({
  id,
  code: `ORD-12-${id}`,
  orderId: 12,
  orderCode: 'ORD-12',
  status,
  mode: 'Road FTL',
  container: 'alone',
  itemCount: 24,
  weight: '312.00',
  item: { id: 7, sku: 'MHG-2210', name: 'Oak side table', description: 'Solid oak side table with hardware, flat-pack' },
  carrier: null as { id: number; name: string; contactName: string; contactPhone: string } | null,
  pickup: null as { id: number; code: string; name: string } | null,
  destination: { id: 'a-14', nickname: 'Store 14' as string | null, address: '1180 Alder St', city: 'Portland', state: 'OR', zip: '97205' },
  // 09:00 in Portland on the 18th: 02:00 on the 19th, 17:00Z, for the viewer in Tokyo.
  estimatedDeliveryAt: null as string | null,
  carrierInvoiceId: null as number | null,
  notes: null as string | null,
  ...over,
})

const redline = { id: 2, name: 'Redline Carriers', contactName: 'Marcus Hale', contactPhone: '503 555 0188' }

/** Shipments as `GET /shipments` returns them: one in transit with a carrier, one delayed by rail, one pending with nothing set. */
export const shipmentRows = [
  shipmentRow(34, 'in transit', { carrier: redline, pickup: { id: 1, code: 'A1', name: 'Central DC' }, estimatedDeliveryAt: '2026-11-18T17:00:00.000Z' }),
  shipmentRow(35, 'delayed', {
    mode: 'Rail intermodal',
    container: 'pallet',
    itemCount: 3,
    weight: '1455.00',
    item: { id: 8, sku: 'MHG-3001', name: 'Insulated bottles', description: '400 stainless steel 32 oz insulated bottles' },
    carrier: { id: 1, name: 'Prairie Rail Freight', contactName: 'Marcus Oyelaran', contactPhone: '(555) 014-3320' },
    estimatedDeliveryAt: '2026-11-19T22:30:00.000Z',
  }),
  shipmentRow(36, 'pending', { orderId: 14, orderCode: 'ORD-14', code: 'ORD-14-36', mode: 'Road LTL', container: 'box', itemCount: 10, weight: '130.00' }),
]

/** A shipment in full, as `GET /shipments/:id` returns it. */
export const shipmentDetails = (row: (typeof shipmentRows)[number], over: Record<string, unknown> = {}) => ({
  ...row,
  client: 'Maple & Birch Retail',
  stops: [
    { position: 1, label: 'Portland rail ramp', latitude: 45.5152, longitude: -122.6784 },
    { position: 2, label: 'Spokane yard', latitude: 47.6588, longitude: -117.426 },
  ],
  carrierInvoice: null as { id: number; invoiceNumber: string } | null,
  invoiceOptions: [{ id: 5, invoiceNumber: 'NL-88213' }],
  ...over,
})

/** Orders waiting for a plan, as `GET /shipments/unplanned` returns them. */
export const unplannedOrders = [
  {
    orderId: 15,
    code: 'ORD-15',
    client: 'Maple & Birch Retail',
    destination: { id: 'a-14', nickname: 'Store 14' as string | null, address: '1180 Alder St', city: 'Portland', state: 'OR', zip: '97205' },
    requestedDeliveryAt: '2026-11-19T22:30:00.000Z',
    lines: [
      {
        itemId: 7, sku: 'MHG-2210', name: 'Oak side table', description: 'Solid oak side table with hardware, flat-pack', container: 'alone', ordered: 24, planned: 0, remaining: 24, weight: '312.00',
        location: { code: 'LC01', building: { id: 1, code: 'BA01', name: 'Building A' }, warehouse: { id: 1, code: 'A1', name: 'Central DC' } } as { code: string; building: { id: number; code: string; name: string }; warehouse: { id: number; code: string; name: string } } | null,
      },
      { itemId: 8, sku: 'MHG-3001', name: 'Insulated bottles', description: '400 stainless steel 32 oz insulated bottles', container: 'pallet', ordered: 10, planned: 0, remaining: 10, weight: '4850.00', location: null },
    ],
  },
]

/** What the Financials list holds: a drafted invoice to a client, a flagged carrier invoice billing two shipments, and an overdue one billing none. */
export const financialRows = [
  {
    key: 'outgoing-1',
    kind: 'outgoing' as const,
    id: 1,
    number: 'LF-2026-0415',
    company: 'Maple & Birch Retail',
    reference: [{ kind: 'order' as const, id: 12, code: 'ORD-12' }],
    status: 'drafted',
    date: '2026-11-15T12:00:00.000Z',
    deadline: '2026-12-15T12:00:00.000Z',
    amount: '2250.00',
    overdue: false,
  },
  {
    key: 'incoming-3',
    kind: 'incoming' as const,
    id: 3,
    number: 'NL-88213',
    company: 'Northline Haulage',
    reference: [
      { kind: 'shipment' as const, id: 34, code: 'ORD-12-34' },
      { kind: 'shipment' as const, id: 35, code: 'ORD-12-35' },
    ],
    status: 'flagged',
    date: '2026-11-12T12:00:00.000Z',
    deadline: '2026-12-02T12:00:00.000Z',
    amount: '4812.40',
    overdue: false,
  },
  {
    key: 'incoming-4',
    kind: 'incoming' as const,
    id: 4,
    number: 'PRRF-5521',
    company: 'Prairie Rail Freight',
    reference: [] as { kind: 'shipment'; id: number; code: string }[],
    status: 'unprocessed',
    date: '2026-11-01T12:00:00.000Z',
    deadline: '2026-11-10T12:00:00.000Z',
    amount: '2840.00',
    overdue: true,
  },
]

/** The Financials page's clock: 17 Nov 2026, so the fixtures' deadlines are in days or overdue. */
export const FINANCIALS_NOW = '2026-11-17T12:00:00.000Z'

/** An outgoing invoice in full, as `GET /invoices/:id` returns it. */
export const outgoingDetails = (over: Record<string, unknown> = {}) => ({
  kind: 'outgoing' as const,
  id: 1,
  number: 'LF-2026-0415',
  status: 'drafted',
  client: { id: 'c-maple', name: 'Maple & Birch Retail' },
  order: { id: 12, code: 'ORD-12' },
  accountingContact: { name: 'Carla Mendez', email: 'ap@maple.test', phone: '208-555-0111', source: 'accounting' as 'accounting' | 'contact person' },
  carrierCost: '1791.67',
  markupPercent: '20.00',
  amount: '2150.00',
  adjustments: [
    { id: 1, kind: 'charge' as const, description: 'Detention fee', amount: '150.00' },
    { id: 2, kind: 'discount' as const, description: 'Volume discount', amount: '50.00' },
  ],
  adjustmentsTotal: '100.00',
  adjustedTotal: '2250.00',
  lateFee: null as { months: number; percent: string; amount: string } | null,
  totalDue: '2250.00',
  createdAt: '2026-11-15T12:00:00.000Z',
  deadline: '2026-12-15T12:00:00.000Z',
  sentAt: null as string | null,
  paidAt: null as string | null,
  notes: null as string | null,
  overdue: false,
  communications: [
    { id: 1, channel: 'Email', occurredAt: '2026-11-14T17:00:00.000Z', description: 'Asked for a PO number.', by: 'Josephine Cortez' },
  ],
  ...over,
})

/** An incoming invoice in full, as `GET /carrier-invoices/:id` returns it. */
export const incomingDetails = (over: Record<string, unknown> = {}) => ({
  kind: 'incoming' as const,
  id: 3,
  invoiceNumber: 'NL-88213',
  status: 'flagged',
  carrier: { id: 5, name: 'Northline Haulage' },
  accountingContact: { name: 'Alicia Brandt', email: 'ap@northline.example', phone: '(555) 014-2290', source: 'accounting' as 'accounting' | 'contact person' },
  amount: '4812.40',
  receivedAt: '2026-11-12T12:00:00.000Z',
  deadline: '2026-12-02T12:00:00.000Z',
  url: null as string | null,
  notes: null as string | null,
  overdue: false,
  shipments: [
    { id: 34, code: 'ORD-12-34' },
    { id: 35, code: 'ORD-12-35' },
  ],
  ...over,
})

/** Orders ready to bill, as `GET /financials/billable` returns them: they have a carrier invoice and no invoice of their own. */
export const billableOrders = [
  { id: 12, code: 'ORD-12', client: 'Maple & Birch Retail', carrierCost: '400.00', amount: '480.00' },
  { id: 14, code: 'ORD-14', client: 'Harbor Street Grocers', carrierCost: '600.00', amount: '720.00' },
]

export const billingSettings = { markupPercent: '20.00', lateFeeMonthlyPercent: '1.50' }
