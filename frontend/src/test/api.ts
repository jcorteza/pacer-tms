import { http, HttpResponse } from 'msw'
import { billableOrders, billingSettings, buildings, carrierRows, clientRows, documentRows, financialRows, incomingDetails, outgoingDetails, orderAddresses, orderCatalogue, orderDetails, orderRows, shipmentDetails, shipmentRows, unplannedOrders, clients, itemLocations, mapleActivity, items, managers, sites } from './fixtures.ts'
import { renoWarehouse, renoWeek } from './schedule-fixtures.ts'
import { server } from './server.ts'

export type LoggedRequest = { method: string; path: string; body?: unknown; sessionId: string | null }

/** The page envelope the backend wraps every list in. */
export const pageOf = <T>(data: T[], page = 1, pageSize = 50, total = data.length) => ({
  data,
  page,
  pageSize,
  total,
  totalPages: Math.ceil(total / pageSize),
})

type Row = Record<string, unknown> & { id: number | string }

/** What the backend accepts as an item's container. */
const ITEM_CONTAINERS = ['box', 'crate', 'pallet', 'alone']

/**
 * A stand-in for the backend's resources, kept in memory so a POST or PATCH shows up
 * in the next GET. `log` records every call (with the session header it carried).
 */
export function serveConfiguration({ pageSize = 50 }: { pageSize?: number } = {}) {
  const tables: Record<string, Row[]> = {
    'warehouse-codes': structuredClone(sites),
    'building-codes': structuredClone(buildings),
    items: structuredClone(items),
    'item-locations': structuredClone(itemLocations),
    clients: structuredClone(clients),
  }
  const log: LoggedRequest[] = []
  const failures = new Map<string, number>()
  let nextId = 100

  /** Make the next `method` call to `resource` answer with `status`. */
  const failNext = (method: 'POST' | 'PATCH', resource: string, status = 500) => failures.set(`${method} ${resource}`, status)
  const failureFor = (method: string, resource: string) => {
    const status = failures.get(`${method} ${resource}`)
    failures.delete(`${method} ${resource}`)
    return status ? new HttpResponse(null, { status }) : undefined
  }
  const record = async (request: Request, hasBody: boolean) => {
    const path = new URL(request.url).pathname.replace(/^\/api/, '')
    const body = hasBody ? await request.json() : undefined
    log.push({ method: request.method, path, body, sessionId: request.headers.get('x-session-id') })
    return body as Record<string, unknown>
  }

  server.use(
    http.get('*/api/users', async ({ request }) => {
      await record(request, false)
      return HttpResponse.json(pageOf(managers))
    }),
    http.get('*/api/:resource', async ({ request, params }) => {
      await record(request, false)
      const rows = tables[params.resource as string]
      if (!rows) return new HttpResponse(null, { status: 404 })
      const page = Number(new URL(request.url).searchParams.get('page') ?? 1)
      return HttpResponse.json(pageOf(rows.slice((page - 1) * pageSize, page * pageSize), page, pageSize, rows.length))
    }),
    http.post('*/api/:resource', async ({ request, params }) => {
      const resource = params.resource as string
      const body = await record(request, true)
      const failure = failureFor('POST', resource)
      if (failure) return failure
      // Like the backend: an item must say what it ships in.
      if (resource === 'items' && !ITEM_CONTAINERS.includes(body.container as string)) return new HttpResponse(null, { status: 400 })
      const row = { id: nextId++, code: `N${nextId}`, ...body } as Row
      tables[resource].push(row)
      return HttpResponse.json(row, { status: 201 })
    }),
    http.patch('*/api/:resource/:id', async ({ request, params }) => {
      const resource = params.resource as string
      const body = await record(request, true)
      const failure = failureFor('PATCH', resource)
      if (failure) return failure
      const row = tables[resource].find((r) => String(r.id) === params.id)
      if (!row) return new HttpResponse(null, { status: 404 })
      Object.assign(row, body)
      return HttpResponse.json(row)
    }),
  )

  return { log, tables, failNext, calls: (method: string, path: string) => log.filter((r) => r.method === method && r.path === path) }
}

/** A stand-in for `GET /team`. `log` records each request for it. */
export function serveTeam(reportees: unknown[], { pageSize = 50 }: { pageSize?: number } = {}) {
  const log: string[] = []
  server.use(
    http.get('*/api/team', ({ request }) => {
      log.push(request.url)
      const page = Number(new URL(request.url).searchParams.get('page') ?? 1)
      return HttpResponse.json(pageOf(reportees.slice((page - 1) * pageSize, page * pageSize), page, pageSize, reportees.length))
    }),
  )
  return { log }
}

type ScheduleWeekBody = Record<string, unknown> & { warehouse: { id: number }; weekStart: string }

/** A stand-in for the schedule routes. A week that wasn't provided answers 404. */
export function serveSchedule({
  warehouses = [renoWarehouse],
  weeks = [renoWeek],
}: { warehouses?: { id: number; name: string; timezone: string }[]; weeks?: ScheduleWeekBody[] } = {}) {
  const log: string[] = []
  const saved: { warehouseId: string; week: string | null; body: unknown }[] = []
  let failure: { status: number; message: string | string[] } | null = null
  server.use(
    http.put('*/api/schedule/warehouses/:id', async ({ request, params }) => {
      const week = new URL(request.url).searchParams.get('week')
      if (failure) {
        const { status, message } = failure
        failure = null
        return HttpResponse.json({ message }, { status })
      }
      saved.push({ warehouseId: String(params.id), week, body: await request.json() })
      return HttpResponse.json(weeks.find((w) => String(w.warehouse.id) === params.id && w.weekStart === week))
    }),
    http.get('*/api/schedule/warehouses', ({ request }) => {
      log.push(request.url)
      return HttpResponse.json(warehouses)
    }),
    http.get('*/api/schedule/warehouses/:id', ({ request, params }) => {
      log.push(request.url)
      const weekStart = new URL(request.url).searchParams.get('week')
      const week = weeks.find((w) => String(w.warehouse.id) === params.id && w.weekStart === weekStart)
      return week ? HttpResponse.json(week) : new HttpResponse(null, { status: 404 })
    }),
  )

  /** The weeks asked for, in order. */
  const weekRequests = () =>
    log.flatMap((url) => {
      const { pathname, searchParams } = new URL(url)
      const match = pathname.match(/\/schedule\/warehouses\/(\d+)$/)
      return match ? [{ warehouseId: match[1], week: searchParams.get('week') }] : []
    })

  /** What has been saved, in order. */
  const saves = () => saved
  const failNextSave = (status: number, message: string | string[]) => {
    failure = { status, message }
  }

  return { log, weekRequests, saves, failNextSave }
}

/** A stand-in for the client routes, kept in memory so a save shows up in the next list. */
export function serveClients({ rows = clientRows }: { rows?: typeof clientRows } = {}) {
  const table: Record<string, unknown>[] = structuredClone(rows)
  const log: LoggedRequest[] = []
  let failure: { status: number; message: string } | null = null
  const failNextSave = (status: number, message: string) => {
    failure = { status, message }
  }
  const record = async (request: Request, hasBody: boolean) => {
    const path = new URL(request.url).pathname.replace(/^\/api/, '')
    const body = hasBody ? await request.json() : undefined
    log.push({ method: request.method, path, body, sessionId: request.headers.get('x-session-id') })
    return body as Record<string, unknown>
  }
  const refusal = () => {
    if (!failure) return null
    const { status, message } = failure
    failure = null
    return HttpResponse.json({ message }, { status })
  }

  server.use(
    http.get('*/api/clients', async ({ request }) => {
      await record(request, false)
      return HttpResponse.json(pageOf(table))
    }),
    http.get('*/api/clients/:id/activity', async ({ request, params }) => {
      await record(request, false)
      const none = { openOrders: 0, openInvoices: 0, outstanding: '0.00', latestOrder: null }
      return HttpResponse.json(params.id === 'c-maple' ? mapleActivity : none)
    }),
    http.post('*/api/clients', async ({ request }) => {
      const body = await record(request, true)
      const refused = refusal()
      if (refused) return refused
      const row = { id: 'c-new', notes: null, ...body }
      table.push(row)
      return HttpResponse.json(row, { status: 201 })
    }),
    http.patch('*/api/clients/:id', async ({ request, params }) => {
      const body = await record(request, true)
      const refused = refusal()
      if (refused) return refused
      const row = table.find((r) => r.id === params.id)!
      Object.assign(row, body)
      return HttpResponse.json(row)
    }),
  )

  /** What was sent with each save, in order. */
  const saves = () => log.filter((r) => r.method !== 'GET')

  return { log, saves, failNextSave }
}

/** A stand-in for the carrier routes, kept in memory so a save shows up in the next list. */
export function serveCarriers({ rows = carrierRows }: { rows?: typeof carrierRows } = {}) {
  const table: Record<string, unknown>[] = structuredClone(rows)
  const log: string[] = []
  const saves: { path: string; body: unknown }[] = []
  let failure: { status: number; message: string } | null = null
  const failNextSave = (status: number, message: string) => {
    failure = { status, message }
  }

  server.use(
    http.get('*/api/carriers', ({ request }) => {
      log.push(request.url)
      return HttpResponse.json(pageOf(table))
    }),
    http.patch('*/api/carriers/:id', async ({ request, params }) => {
      const body = (await request.json()) as Record<string, unknown>
      saves.push({ path: `/carriers/${String(params.id)}`, body })
      if (failure) {
        const { status, message } = failure
        failure = null
        return HttpResponse.json({ message }, { status })
      }
      const row = table.find((r) => String(r.id) === params.id)!
      Object.assign(row, body)
      return HttpResponse.json(row)
    }),
  )

  return { log, saves, failNextSave }
}

/** A stand-in for the document routes and the company lists the dialog offers. `total` fakes a longer list. */
export function serveDocuments({ rows = documentRows, total }: { rows?: typeof documentRows; total?: number } = {}) {
  const table: Record<string, unknown>[] = structuredClone(rows)
  const queries: Record<string, string>[] = []
  const saves: { method: string; path: string; body: unknown }[] = []
  const counts = { requested: 14, flagged: 4, blocked: 2 }
  const countQueries: Record<string, string>[] = []
  let failure: number | null = null
  const failNextSave = (status: number) => {
    failure = status
  }
  const save = async (request: Request) => {
    const body = (await request.json()) as Record<string, unknown>
    saves.push({ method: request.method, path: new URL(request.url).pathname.replace(/^\/api/, ''), body })
    const status = failure
    failure = null
    return { body, refused: status ? new HttpResponse(null, { status }) : null }
  }

  server.use(
    http.get('*/api/documents', ({ request }) => {
      const query = Object.fromEntries(new URL(request.url).searchParams)
      queries.push(query)
      return HttpResponse.json(pageOf(table, Number(query.page ?? 1), 10, total ?? table.length))
    }),
    http.get('*/api/documents/counts', ({ request }) => {
      const query = Object.fromEntries(new URL(request.url).searchParams)
      countQueries.push(query)
      // Narrowed to shipping labels, there is one requested and nothing else.
      return HttpResponse.json(query.type === 'shipping label' ? { requested: 1, flagged: 0, blocked: 0 } : counts)
    }),
    http.post('*/api/documents', async ({ request }) => {
      const { body, refused } = await save(request)
      if (refused) return refused
      counts.requested += 1
      table.unshift({ ...table[0], ...body, id: 99, code: 'PKL-99', url: null })
      return HttpResponse.json(table[0], { status: 201 })
    }),
    http.patch('*/api/documents/:id', async ({ request, params }) => {
      const { body, refused } = await save(request)
      if (refused) return refused
      if (body.status === 'flagged') counts.flagged += 1
      const row = table.find((r) => String(r.id) === params.id)!
      Object.assign(row, body)
      return HttpResponse.json(row)
    }),
    http.get('*/api/clients', () => HttpResponse.json(pageOf(clientRows))),
    http.get('*/api/carriers', () => HttpResponse.json(pageOf(carrierRows))),
  )

  /** The latest list request's parameters. */
  const lastQuery = () => queries.at(-1)

  /** The latest counts request's parameters. */
  const lastCountQuery = () => countQueries.at(-1)

  return { queries, lastQuery, lastCountQuery, saves, failNextSave }
}

/** A stand-in for the order routes and what the dialog offers: clients, their addresses and items. */
/** `total` fakes a longer list than the rows given. */
export function serveOrders({
  rows = orderRows,
  attention,
  total,
}: { rows?: typeof orderRows; attention?: typeof orderRows; total?: number } = {}) {
  const table: Record<string, unknown>[] = structuredClone(rows)
  const queries: Record<string, string>[] = []
  const saves: { method: string; path: string; body: unknown }[] = []
  const addresses = structuredClone(orderAddresses)
  const clients = structuredClone(clientRows) as Record<string, unknown>[]
  let failure: number | null = null
  const failNextSave = (status: number) => {
    failure = status
  }
  const take = async (request: Request) => {
    const body = (await request.json()) as Record<string, unknown>
    saves.push({ method: request.method, path: new URL(request.url).pathname.replace(/^\/api/, ''), body })
    const status = failure
    failure = null
    return { body, refused: status ? new HttpResponse(null, { status }) : null }
  }

  server.use(
    http.get('*/api/orders/attention', () => HttpResponse.json(attention ?? table.filter((r) => r.status === 'flagged'))),
    http.get('*/api/orders', ({ request }) => {
      const query = Object.fromEntries(new URL(request.url).searchParams)
      queries.push(query)
      return HttpResponse.json(pageOf(table, Number(query.page ?? 1), 10, total ?? table.length))
    }),
    http.get('*/api/orders/:id', ({ params }) => {
      const row = table.find((r) => String(r.id) === params.id) as (typeof orderRows)[number]
      return HttpResponse.json(orderDetails(row))
    }),
    http.post('*/api/orders', async ({ request }) => {
      const { body, refused } = await take(request)
      if (refused) return refused
      const row = { ...orderRows[2], id: 99, code: 'ORD-99', status: 'open', ...body }
      table.unshift(row)
      return HttpResponse.json(orderDetails(row as (typeof orderRows)[number]), { status: 201 })
    }),
    http.patch('*/api/orders/:id', async ({ request, params }) => {
      const { body, refused } = await take(request)
      if (refused) return refused
      const row = table.find((r) => String(r.id) === params.id)!
      Object.assign(row, body)
      return HttpResponse.json(orderDetails(row as (typeof orderRows)[number]))
    }),
    http.get('*/api/shipping-addresses', () => HttpResponse.json(pageOf(addresses))),
    http.post('*/api/shipping-addresses', async ({ request }) => {
      const { body, refused } = await take(request)
      if (refused) return refused
      const row = { id: 'a-new', nickname: null, ...body } as (typeof addresses)[number]
      addresses.push(row)
      return HttpResponse.json(row, { status: 201 })
    }),
    http.get('*/api/items', () => HttpResponse.json(pageOf(orderCatalogue))),
    http.get('*/api/clients', () => HttpResponse.json(pageOf(clients))),
    http.post('*/api/clients', async ({ request }) => {
      const { body, refused } = await take(request)
      if (refused) return refused
      const row = { id: 'c-new', notes: null, ...body }
      clients.push(row)
      return HttpResponse.json(row, { status: 201 })
    }),
  )

  /** The latest list request's parameters. */
  const lastQuery = () => queries.at(-1)

  return { queries, lastQuery, saves, failNextSave }
}

/** A stand-in for the shipment routes, and what its dialogs offer: carriers and warehouses. */
export function serveShipments({
  rows = shipmentRows,
  unplanned = unplannedOrders,
  counts = { delayed: 1, flagged: 0 },
  total,
}: { rows?: typeof shipmentRows; unplanned?: typeof unplannedOrders; counts?: { delayed: number; flagged: number }; total?: number } = {}) {
  const table: Record<string, unknown>[] = structuredClone(rows)
  const waiting = structuredClone(unplanned)
  const queries: Record<string, string>[] = []
  const countQueries: Record<string, string>[] = []
  const saves: { method: string; path: string; body: unknown }[] = []
  let failure: number | null = null
  const failNextSave = (status: number) => {
    failure = status
  }
  const take = async (request: Request) => {
    const body = (await request.json()) as Record<string, unknown>
    saves.push({ method: request.method, path: new URL(request.url).pathname.replace(/^\/api/, ''), body })
    const status = failure
    failure = null
    return { body, refused: status ? new HttpResponse(null, { status }) : null }
  }
  const stopsOf: Record<string, unknown[]> = {}
  const detailsOf = (id: string) => {
    const row = table.find((r) => String(r.id) === id) as (typeof shipmentRows)[number]
    return shipmentDetails(row, id in stopsOf ? { stops: stopsOf[id] } : {})
  }

  server.use(
    http.get('*/api/shipments/counts', ({ request }) => {
      countQueries.push(Object.fromEntries(new URL(request.url).searchParams))
      return HttpResponse.json(counts)
    }),
    http.get('*/api/shipments/unplanned', () => HttpResponse.json(waiting)),
    http.post('*/api/shipments/plan', async ({ request }) => {
      const { body, refused } = await take(request)
      if (refused) return refused
      waiting.splice(0, waiting.length)
      return HttpResponse.json(body.shipments as object[], { status: 201 })
    }),
    http.get('*/api/shipments', ({ request }) => {
      const query = Object.fromEntries(new URL(request.url).searchParams)
      queries.push(query)
      return HttpResponse.json(pageOf(table, Number(query.page ?? 1), 10, total ?? table.length))
    }),
    http.get('*/api/shipments/:id', ({ params }) => HttpResponse.json(detailsOf(String(params.id)))),
    http.patch('*/api/shipments/:id', async ({ request, params }) => {
      const { body, refused } = await take(request)
      if (refused) return refused
      const row = table.find((r) => String(r.id) === params.id)!
      const { carrierId, ...rest } = body
      Object.assign(row, rest)
      // The row carries the carrier itself, not its id.
      if ('carrierId' in body) row.carrier = carrierRows.find((carrier) => carrier.id === carrierId) ?? null
      return HttpResponse.json(detailsOf(String(params.id)))
    }),
    http.put('*/api/shipments/:id/stops', async ({ request, params }) => {
      const { body, refused } = await take(request)
      if (refused) return refused
      stopsOf[String(params.id)] = (body.stops as unknown[]).map((stop, n) => ({ position: n + 1, ...(stop as object) }))
      return HttpResponse.json(detailsOf(String(params.id)))
    }),
    http.get('*/api/carriers', () => HttpResponse.json(pageOf(carrierRows))),
    http.get('*/api/warehouse-codes', () => HttpResponse.json(pageOf(sites))),
  )

  return { queries, lastQuery: () => queries.at(-1), lastCountQuery: () => countQueries.at(-1), saves, failNextSave }
}

/** A stand-in for the invoice routes and what their dialogs offer: carriers, billable orders and the billing settings. */
export function serveFinancials({
  rows = financialRows,
  counts = { blocked: 5, flagged: 4, disputed: 3, overdue: 2 },
  total,
  outgoing = outgoingDetails(),
  incoming = incomingDetails(),
  billable = billableOrders,
}: {
  rows?: typeof financialRows
  counts?: { blocked: number; flagged: number; disputed: number; overdue: number }
  total?: number
  outgoing?: ReturnType<typeof outgoingDetails>
  incoming?: ReturnType<typeof incomingDetails>
  billable?: typeof billableOrders
} = {}) {
  const table: Record<string, unknown>[] = structuredClone(rows)
  const queries: Record<string, string>[] = []
  const countQueries: Record<string, string>[] = []
  const saves: { method: string; path: string; body: unknown }[] = []
  let failure: { status: number; message?: string } | null = null
  const failNextSave = (status: number, message?: string) => {
    failure = { status, message }
  }
  const take = async (request: Request) => {
    const text = await request.text()
    const body = text ? (JSON.parse(text) as Record<string, unknown>) : undefined
    saves.push({ method: request.method, path: new URL(request.url).pathname.replace(/^\/api/, ''), body })
    const failed = failure
    failure = null
    return { body, refused: failed ? HttpResponse.json({ message: failed.message ?? 'Failed' }, { status: failed.status }) : null }
  }
  const invoice = structuredClone(outgoing)
  const bill = structuredClone(incoming)

  server.use(
    http.get('*/api/financials/counts', ({ request }) => {
      countQueries.push(Object.fromEntries(new URL(request.url).searchParams))
      return HttpResponse.json(counts)
    }),
    http.get('*/api/financials/billable', () => HttpResponse.json(billable)),
    http.get('*/api/financials', ({ request }) => {
      const query = Object.fromEntries(new URL(request.url).searchParams)
      queries.push(query)
      return HttpResponse.json(pageOf(table, Number(query.page ?? 1), 10, total ?? table.length))
    }),
    http.get('*/api/billing-settings', () => HttpResponse.json(billingSettings)),
    http.get('*/api/invoices/:id', () => HttpResponse.json(invoice)),
    http.get('*/api/carrier-invoices/:id', () => HttpResponse.json(bill)),
    http.post('*/api/invoices/:id/adjustments', async ({ request }) => {
      const { body, refused } = await take(request)
      if (refused) return refused
      const entry = { id: 99, ...body } as (typeof invoice.adjustments)[number]
      invoice.adjustments.push({ ...entry, amount: Number(entry.amount).toFixed(2) })
      return HttpResponse.json(invoice, { status: 201 })
    }),
    http.delete('*/api/invoices/:id/adjustments/:adjustmentId', async ({ request, params }) => {
      const { refused } = await take(request)
      if (refused) return refused
      invoice.adjustments = invoice.adjustments.filter((a) => String(a.id) !== params.adjustmentId)
      return HttpResponse.json(invoice)
    }),
    http.post('*/api/invoices/:id/communications', async ({ request }) => {
      const { body, refused } = await take(request)
      if (refused) return refused
      invoice.communications.unshift({ id: 99, by: 'Dana', ...body } as (typeof invoice.communications)[number])
      return HttpResponse.json(invoice, { status: 201 })
    }),
    http.post('*/api/invoices', async ({ request }) => {
      const { refused } = await take(request)
      if (refused) return refused
      return HttpResponse.json(invoice, { status: 201 })
    }),
    http.post('*/api/carrier-invoices', async ({ request }) => {
      const { refused } = await take(request)
      if (refused) return refused
      return HttpResponse.json(bill, { status: 201 })
    }),
    http.patch('*/api/invoices/:id', async ({ request }) => {
      const { body, refused } = await take(request)
      if (refused) return refused
      Object.assign(invoice, body)
      return HttpResponse.json(invoice)
    }),
    http.patch('*/api/carrier-invoices/:id', async ({ request }) => {
      const { body, refused } = await take(request)
      if (refused) return refused
      Object.assign(bill, body)
      return HttpResponse.json(bill)
    }),
    http.get('*/api/carriers', () => HttpResponse.json(pageOf(carrierRows))),
  )

  return { queries, lastQuery: () => queries.at(-1), lastCountQuery: () => countQueries.at(-1), saves, failNextSave }
}

/** A stand-in for the billing settings, for the Configuration page. */
export function serveBilling() {
  const saves: { method: string; path: string; body: unknown }[] = []
  let failure: number | null = null
  const settings = { ...billingSettings }

  server.use(
    http.get('*/api/billing-settings', () => HttpResponse.json(settings)),
    http.patch('*/api/billing-settings', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      saves.push({ method: 'PATCH', path: '/billing-settings', body })
      const status = failure
      failure = null
      if (status) return new HttpResponse(null, { status })
      for (const [key, value] of Object.entries(body)) (settings as Record<string, string>)[key] = Number(value).toFixed(2)
      return HttpResponse.json(settings)
    }),
  )

  return {
    saves,
    failNextSave: (status: number) => {
      failure = status
    },
  }
}

export type Alerts = { financials?: number; shipments?: number; orders?: number }

/** A stand-in for `GET /alerts`, counting each request and letting a test change the answer or make one fail. */
export function serveAlerts(initial: Alerts = {}) {
  let counts = initial
  let failures = 0
  const requests = { count: 0 }

  server.use(
    http.get('*/api/alerts', () => {
      requests.count += 1
      if (failures > 0) {
        failures -= 1
        return new HttpResponse(null, { status: 500 })
      }
      return HttpResponse.json(counts)
    }),
  )

  return {
    requests,
    set: (next: Alerts) => {
      counts = next
    },
    failNext: () => {
      failures += 1
    },
  }
}
