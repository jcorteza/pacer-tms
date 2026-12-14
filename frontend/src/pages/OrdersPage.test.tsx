import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { Session } from '../auth/session.ts'
import { serveOrders } from '../test/api.ts'
import { orderRows, sessionWithRoles, warehouseManagerSession } from '../test/fixtures.ts'
import { currentLocation, renderApp } from '../test/render.tsx'
import { server } from '../test/server.ts'

type User = ReturnType<typeof userEvent.setup>

const dispatcher = sessionWithRoles('Dispatcher')
const customerService = sessionWithRoles('Customer Service')

async function open(served: Parameters<typeof serveOrders>[0] = {}, as: Session = dispatcher) {
  const api = serveOrders(served)
  const user = userEvent.setup()
  renderApp('/orders', { session: as })
  await within(await screen.findByRole('region', { name: 'All orders' })).findByRole('row', { name: /ORD-12/ })
  return { api, user }
}

const all = () => within(screen.getByRole('region', { name: 'All orders' }))
const attention = () => within(screen.getByRole('region', { name: 'Needs attention' }))
const dialog = () => within(screen.getByRole('dialog'))
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
const field = (label: string) => dialog().getByLabelText(new RegExp(`^${label}( \\(|$)`))
const press = (user: User, name: string) => user.click(dialog().getByRole('button', { name }))
const filterButton = (name: string) => within(screen.getByRole('group', { name: 'Filter orders' })).getByRole('button', { name })
const cells = (name: RegExp) => all().getByRole('row', { name }).querySelectorAll('td')

async function openOrder(user: User, code = 'ORD-12') {
  await user.click(within(all().getByRole('row', { name: new RegExp(code) })).getAllByRole('cell')[2])
  await screen.findByRole('dialog', { name: code })
  await dialog().findByRole('region', { name: 'Items' })
}

describe('orders page', () => {
  describe('who may open it', () => {
    it.each(['Operations Management', 'Dispatcher', 'Customer Service'])('given %s, offers Orders in the nav and lists them', async (role: string) => {
      await open({}, sessionWithRoles(role))

      expect(screen.getByRole('heading', { level: 1, name: 'Orders' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute('aria-current', 'page')
    })

    it.each([
      ['Warehouse Management', warehouseManagerSession],
      ['Warehouse', sessionWithRoles('Warehouse')],
    ])('given only %s, shows the placeholder and requests nothing', async (_role: string, as: Session) => {
      const api = serveOrders()
      renderApp('/orders', { session: as })

      expect(await screen.findByText(/nothing to see here/i)).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Orders' })).not.toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 50)) // long enough for a stray request to show up
      expect(api.queries).toHaveLength(0)
    })
  })

  describe('accounting', () => {
    it.each(['Accounting Operations', 'Accounting Management'])('given %s, lists the orders without ways to add one', async (role: string) => {
      await open({}, sessionWithRoles(role))

      expect(screen.getByRole('link', { name: 'Orders' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Add order' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'New client' })).not.toBeInTheDocument()
    })

    it('opens an order to read, with every field locked and nothing to save', async () => {
      const { user } = await open({}, sessionWithRoles('Accounting Management'))

      await openOrder(user)

      expect(field('Client reference')).toBeDisabled()
      expect(field('Requested delivery')).toBeDisabled()
      expect(field('Estimated delivery')).toBeDisabled()
      expect(field('Status')).toBeDisabled()
      expect(field('Notes')).toBeDisabled()
      expect(dialog().queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
    })
  })

  describe('an order’s own address', () => {
    it('opens the order from its address, and leaves the list when it is closed', async () => {
      serveOrders()
      renderApp('/orders/12', { session: dispatcher })

      const shown = await screen.findByRole('dialog', { name: 'ORD-12' })
      await within(shown).findByRole('region', { name: 'Items' })
      await userEvent.setup().click(within(shown).getByRole('button', { name: 'Cancel' }))

      await noDialog()
      expect(currentLocation().pathname).toBe('/orders')
      expect(await screen.findByRole('region', { name: 'All orders' })).toBeInTheDocument()
    })

    it('says so when the order cannot be loaded', async () => {
      serveOrders({ rows: [] })
      server.use(http.get('*/api/orders/:id', () => new HttpResponse(null, { status: 404 })))
      renderApp('/orders/999', { session: dispatcher })

      expect(await screen.findByText('Could not load the order. Try again.')).toBeInTheDocument()
    })

    it('shows the placeholder, not the order, to roles that may not read orders', async () => {
      serveOrders()
      renderApp('/orders/12', { session: warehouseManagerSession })

      expect(await screen.findByText(/nothing to see here/i)).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  describe('the list', () => {
    it('has these columns, for every order', async () => {
      await open()

      const headings = within(all().getByRole('table')).getAllByRole('columnheader').map((h) => h.textContent)
      expect(headings).toEqual(['Order', 'Client', 'Destination', 'Estimated delivery', 'Status', 'Shipments'])
      expect(all().getAllByRole('row')).toHaveLength(4)
    })

    it('shows an order with its client, destination, estimate, status and shipments', async () => {
      await open()

      const [order, client, destination, estimate, status, shipments] = cells(/ORD-12/)
      expect(order).toHaveTextContent('ORD-12')
      expect(client).toHaveTextContent('Maple & Birch Retail')
      expect(destination).toHaveTextContent('Store 14 · 1180 Alder St, Portland, OR')
      expect(cells(/ORD-14/)[2]).toHaveTextContent(/^18 Harbor St, Cleveland, OH$/)
      expect(estimate).toHaveTextContent('19 Nov 2026, 2:00 AM GMT+9')
      expect(estimate).not.toHaveTextContent('Requested')
      expect(status).toHaveTextContent('In progress')
      expect(shipments).toHaveTextContent('2 of 3 shipped')
    })

    it("shows a delivery on the viewer's own clock, even when that is another day than where it goes", async () => {
      // The moments are on 18 and 19 Nov in UTC and Portland; Tokyo, where these tests run, is already a day on.
      const { user } = await open()

      expect(cells(/ORD-12/)[3]).toHaveTextContent('19 Nov 2026, 2:00 AM GMT+9')
      expect(cells(/ORD-14/)[3]).toHaveTextContent('20 Nov 2026, 7:30 AM GMT+9')
      await openOrder(user)
      expect(field('Requested delivery')).toHaveValue('2026-11-20T07:30')
      expect(field('Estimated delivery')).toHaveValue('2026-11-19T02:00')
    })

    it('given no estimate, shows the requested delivery in its place, saying so', async () => {
      await open()

      const [, , , estimate, , shipments] = cells(/ORD-14/)
      expect(estimate).toHaveTextContent('20 Nov 2026, 7:30 AM GMT+9')
      expect(estimate).toHaveTextContent('Requested')
      expect(shipments).toHaveTextContent('Not planned')
    })

    it.each([
      ['ORD-12', 'In progress'],
      ['ORD-13', 'Flagged'],
      ['ORD-14', 'Open'],
    ])('names the status of %s in words', async (code, label) => {
      await open()

      expect(all().getByRole('row', { name: new RegExp(code) })).toHaveTextContent(label)
    })

    it('given no orders, says so', async () => {
      serveOrders({ rows: [] })
      renderApp('/orders', { session: dispatcher })

      expect(await screen.findByText('No orders yet.')).toBeInTheDocument()
    })

    it('given the server fails, says the orders could not be loaded', async () => {
      server.use(http.get('*/api/orders*', () => new HttpResponse(null, { status: 500 })))
      renderApp('/orders', { session: dispatcher })

      expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    })
  })

  describe('needs attention', () => {
    it('lists the flagged orders with their notes', async () => {
      await open()

      const row = within(attention().getByRole('row', { name: /ORD-13/ }))
      for (const text of ['Maple & Birch Retail', 'Flagged', 'Damaged pallet at the port.', '20 Nov 2026, 7:30 AM GMT+9']) {
        expect(row.getByText(text, { exact: false })).toBeInTheDocument()
      }
      expect(attention().queryByRole('row', { name: /ORD-12/ })).not.toBeInTheDocument()
    })

    it('says so when nothing does', async () => {
      await open({ attention: [] })

      expect(attention().getByText('Nothing needs attention.')).toBeInTheDocument()
    })

    it('opens an order from its row too', async () => {
      const { user } = await open()

      await user.click(within(attention().getByRole('row', { name: /ORD-13/ })).getAllByRole('cell')[1])

      expect(await screen.findByRole('dialog', { name: 'ORD-13' })).toBeInTheDocument()
    })
  })

  describe('finding orders', () => {
    it('searches after typing pauses', async () => {
      const { api, user } = await open()
      const before = api.queries.length

      await user.type(screen.getByRole('searchbox', { name: 'Search orders' }), 'harbor')

      await waitFor(() => expect(api.lastQuery()).toEqual({ page: '1', search: 'harbor' }))
      expect(api.queries.length).toBe(before + 1)
    })

    it.each([
      ['Open', 'open'],
      ['Flagged', 'flagged'],
      ['No plan', 'no plan'],
    ])('filters by %s, and All clears it', async (name: string, value: string) => {
      const { api, user } = await open()
      expect(filterButton('All')).toHaveAttribute('aria-pressed', 'true')

      await user.click(filterButton(name))
      await waitFor(() => expect(api.lastQuery()).toEqual({ page: '1', filter: value }))
      expect(filterButton(name)).toHaveAttribute('aria-pressed', 'true')

      await user.click(filterButton('All'))
      await waitFor(() => expect(api.lastQuery()).toEqual({ page: '1' }))
    })

    it('combines the search and a filter', async () => {
      const { api, user } = await open()

      await user.click(filterButton('Open'))
      await user.type(screen.getByRole('searchbox', { name: 'Search orders' }), 'maple')

      await waitFor(() => expect(api.lastQuery()).toEqual({ page: '1', filter: 'open', search: 'maple' }))
    })

    it('given nothing matches, says so', async () => {
      const { user } = await open()
      server.use(http.get('*/api/orders', () => HttpResponse.json({ data: [], page: 1, pageSize: 10, total: 0, totalPages: 0 })))

      await user.click(filterButton('Flagged'))

      expect(await screen.findByText('No orders match.')).toBeInTheDocument()
    })

    it('moves between pages, stopping at each end', async () => {
      const { api, user } = await open({ total: 27 })
      expect(screen.getByText('Showing 1–3 of 27 orders')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()

      await user.click(screen.getByRole('button', { name: 'Next' }))

      await waitFor(() => expect(api.lastQuery()).toEqual({ page: '2' }))
      expect(await screen.findByText('Showing 11–13 of 27 orders')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled()
    })
  })

  describe('opening an order', () => {
    it('opens from anywhere on its row, and from the keyboard', async () => {
      const { user } = await open()

      await user.click(cells(/ORD-12/)[3])
      expect(await screen.findByRole('dialog', { name: 'ORD-12' })).toBeInTheDocument()
      await press(user, 'Close')

      all().getByRole('button', { name: 'ORD-14' }).focus()
      await user.keyboard('{Enter}')
      expect(await screen.findByRole('dialog', { name: 'ORD-14' })).toBeInTheDocument()
    })

    it('shows the client, reference, destination and dates', async () => {
      const { user } = await open()

      await openOrder(user)

      expect(field('Client')).toHaveValue('Maple & Birch Retail')
      expect(field('Client reference')).toHaveValue('MHG-PO-77120')
      expect(field('Ship to')).toHaveValue('Store 14 · 1180 Alder St, Portland, OR')
      expect(field('Requested delivery')).toHaveValue('2026-11-20T07:30')
      expect(field('Estimated delivery')).toHaveValue('2026-11-19T02:00')
    })

    it('shows when a fulfilled order was fulfilled, and nothing of the kind for the others', async () => {
      const fulfilled = { ...orderRows[0], status: 'fulfilled' as const, fulfilledAt: '2026-11-16T03:00:00.000Z' }
      const { user } = await open({ rows: [fulfilled, orderRows[2]] })

      await openOrder(user)
      expect(field('Fulfilled')).toHaveValue('16 Nov 2026, 12:00 PM GMT+9')
      await press(user, 'Close')

      await openOrder(user, 'ORD-14')
      expect(dialog().queryByLabelText('Fulfilled')).not.toBeInTheDocument()
    })

    describe('reopening a fulfilled order', () => {
      const fulfilledRows = () => [{ ...orderRows[0], status: 'fulfilled' as const, fulfilledAt: '2026-11-16T03:00:00.000Z' }, orderRows[2]]

      it('says the reason is because the order was fulfilled, and that only the audit log keeps it', async () => {
        const { user } = await open({ rows: fulfilledRows() })
        await openOrder(user)

        await user.selectOptions(field('Status'), 'Open')

        expect(field('Reason for reopening')).toHaveAccessibleDescription(
          'This order was fulfilled. Say why it is being reopened. Only the audit log keeps this.',
        )
      })

      it.each(['Open', 'In progress'])('asks why, for the audit log, before going back to %s', async (label: string) => {
        const { api, user } = await open({ rows: fulfilledRows() })
        await openOrder(user)
        expect(dialog().queryByLabelText(/^Reason/)).not.toBeInTheDocument()

        await user.selectOptions(field('Status'), label)
        expect(field('Reason for reopening')).toBeInTheDocument()
        await press(user, 'Save changes')
        expect(field('Reason for reopening')).toHaveAccessibleDescription(/Reason for reopening is required\./)
        expect(api.saves).toEqual([])

        await user.type(field('Reason for reopening'), 'Delivered to the wrong store')
        await press(user, 'Save changes')

        await noDialog()
        expect(api.saves[0].body).toEqual({ status: label.toLowerCase(), reason: 'Delivered to the wrong store' })
      })

      it('asks nothing to flag it or close it, and nothing if the change is undone', async () => {
        const { api, user } = await open({ rows: fulfilledRows() })
        await openOrder(user)

        await user.selectOptions(field('Status'), 'Open')
        await user.selectOptions(field('Status'), 'Fulfilled')
        expect(dialog().queryByLabelText(/^Reason/)).not.toBeInTheDocument()
        await user.selectOptions(field('Status'), 'Flagged')
        expect(dialog().queryByLabelText(/^Reason/)).not.toBeInTheDocument()
        await press(user, 'Save changes')

        await noDialog()
        expect(api.saves[0].body).toEqual({ status: 'flagged' })
      })

      it('asks nothing of an order that was never fulfilled', async () => {
        const { user } = await open()
        await openOrder(user)

        await user.selectOptions(field('Status'), 'Open')

        expect(dialog().queryByLabelText(/^Reason/)).not.toBeInTheDocument()
      })
    })

    it('lists the items with their weights in pounds', async () => {
      const { user } = await open()

      await openOrder(user)

      const items = within(dialog().getByRole('region', { name: 'Items' }))
      expect(items.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['SKU', 'Description', 'Qty', 'Weight (lb)'])
      const row = within(items.getByRole('row', { name: /MHG-2210/ }))
      for (const text of ['Oak side table', '24', '312']) expect(row.getByText(text)).toBeInTheDocument()
      expect(items.getByRole('row', { name: /MHG-0042/ })).toHaveTextContent('432')
    })

    it('keeps Status and Notes in sections of their own, each titled once', async () => {
      const { user } = await open()

      await openOrder(user)

      expect(dialog().getByRole('heading', { name: 'Status' })).toBeInTheDocument()
      expect(dialog().getByRole('heading', { name: 'Notes' })).toBeInTheDocument()
      expect(dialog().queryByRole('heading', { name: 'Status and note' })).not.toBeInTheDocument()
      // Each section's title is its field's label, so the name is not shown twice.
      for (const name of ['Status', 'Notes']) expect(field(name).closest('.titled-field')).not.toBeNull()
    })

    it('lists the shipments, which cannot be edited', async () => {
      const { user } = await open()

      await openOrder(user)

      const shipments = within(dialog().getByRole('region', { name: 'Shipments' }))
      expect(shipments.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Shipment', 'Item', 'Qty', 'Status'])
      expect(shipments.getByRole('row', { name: /ORD-12-34/ })).toHaveTextContent('In transit')
      expect(shipments.getByRole('link', { name: 'ORD-12-34' })).toHaveAttribute('href', '/shipments/34')
      expect(shipments.queryByRole('textbox')).not.toBeInTheDocument()
    })

    it('given no shipments yet, says so where they would be', async () => {
      const { user } = await open()

      await openOrder(user, 'ORD-14')

      const shipments = dialog().getByRole('region', { name: 'Shipments' })
      expect(within(shipments).getByText('Shipments haven’t been planned yet. They are planned on the Shipments page.')).toBeInTheDocument()
      expect(within(shipments).queryByRole('table')).not.toBeInTheDocument()
    })
  })

  describe('editing', () => {
    it('saves only what changed, then shows it', async () => {
      const { api, user } = await open()
      await openOrder(user)

      await user.clear(field('Notes'))
      await user.type(field('Notes'), 'Called the client.')
      await user.selectOptions(field('Status'), 'Flagged')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves).toEqual([{ method: 'PATCH', path: '/orders/12', body: { notes: 'Called the client.', status: 'flagged' } }])
      expect(await all().findByText('Flagged', { selector: 'span' })).toBeInTheDocument()
    })

    it.each([
      ['Dispatcher', dispatcher],
      ['Operations Management', sessionWithRoles('Operations Management')],
    ])('lets %s set the estimated delivery', async (_role: string, as: Session) => {
      const { api, user } = await open({}, as)
      await openOrder(user, 'ORD-14')

      await user.type(field('Estimated delivery'), '2026-11-21T09:15')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves[0].body).toEqual({ estimatedDeliveryAt: '2026-11-21T00:15:00.000Z' })
    })

    it('gives Customer Service the estimated delivery to read, not to change', async () => {
      const { user } = await open({}, customerService)

      await openOrder(user)

      expect(field('Estimated delivery')).toBeDisabled()
      expect(field('Notes')).toBeEnabled()
    })

    it('given a changed requested delivery, sends the exact moment on the viewer’s clock', async () => {
      const { api, user } = await open()
      await openOrder(user)

      await user.clear(field('Requested delivery'))
      await user.type(field('Requested delivery'), '2026-11-25T18:45')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves[0].body).toEqual({ requestedDeliveryAt: '2026-11-25T09:45:00.000Z' })
    })

    it('has no way to change the client, destination or items', async () => {
      const { user } = await open()

      await openOrder(user)

      expect(field('Client')).toBeDisabled()
      expect(field('Ship to')).toBeDisabled()
      expect(dialog().queryByRole('button', { name: 'Add item' })).not.toBeInTheDocument()
    })

    it('given the save fails, says so and keeps what was typed', async () => {
      const { api, user } = await open()
      await openOrder(user)
      api.failNextSave(500)

      await user.type(field('Notes'), 'More')
      await press(user, 'Save changes')

      expect(await dialog().findByRole('alert')).toHaveTextContent(/could not save/i)
      expect(field('Notes')).toHaveValue('More')
    })

    it('given Cancel, saves nothing', async () => {
      const { api, user } = await open()
      await openOrder(user)
      await user.type(field('Notes'), 'More')

      await press(user, 'Cancel')

      await noDialog()
      expect(api.saves).toEqual([])
    })
  })

  describe('adding an order', () => {
    async function openAdd(user: User) {
      await user.click(screen.getByRole('button', { name: 'Add order' }))
      await screen.findByRole('dialog', { name: 'Add order' })
    }
    const MAPLE = 'c-maple'

    async function fillIn(user: User) {
      await user.selectOptions(field('Client'), MAPLE)
      await waitFor(() => expect(within(field('Ship to')).getAllByRole('option').length).toBeGreaterThan(1))
      await user.selectOptions(field('Ship to'), 'a-14')
      await user.type(field('Requested delivery'), '2026-11-19T14:30')
      await press(user, 'Add item')
      await waitFor(() => expect(within(field('Item 1')).getAllByRole('option').length).toBeGreaterThan(1))
      await user.selectOptions(field('Item 1'), '7')
      await user.type(field('Quantity 1'), '24')
    }

    it('creates the order and lists it', async () => {
      const { api, user } = await open()
      await openAdd(user)

      await fillIn(user)
      await user.type(field('Client reference'), 'MHG-PO-1')
      await press(user, 'Create order')

      await noDialog()
      expect(api.saves).toEqual([
        {
          method: 'POST',
          path: '/orders',
          body: {
            clientId: MAPLE,
            deliveryAddressId: 'a-14',
            requestedDeliveryAt: '2026-11-19T05:30:00.000Z',
            clientReference: 'MHG-PO-1',
            items: [{ itemId: 7, quantity: 24 }],
          },
        },
      ])
      expect(await all().findByRole('row', { name: /ORD-99/ })).toBeInTheDocument()
    })

    it("offers only the client's own addresses and items", async () => {
      const { user } = await open()
      await openAdd(user)

      await user.selectOptions(field('Client'), MAPLE)
      await press(user, 'Add item')

      await waitFor(() =>
        expect(within(field('Ship to')).getAllByRole('option').map((o) => o.textContent)).toEqual([
          'Select address',
          'Store 14 · 1180 Alder St, Portland, OR',
          '55 Pine Ave, Salem, OR',
        ]),
      )
      expect(within(field('Item 1')).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Select item',
        'MHG-2210 · Oak side table',
        'MHG-0042 · Ceramic planter',
      ])
    })

    it('shows each item\'s weight as it is added, and removes items', async () => {
      const { user } = await open()
      await openAdd(user)
      await user.selectOptions(field('Client'), MAPLE)
      await press(user, 'Add item')
      await waitFor(() => expect(within(field('Item 1')).getAllByRole('option').length).toBeGreaterThan(1))

      await user.selectOptions(field('Item 1'), '7')
      await user.type(field('Quantity 1'), '24')
      expect(dialog().getByText('312 lb')).toBeInTheDocument()

      await press(user, 'Remove item 1')
      expect(dialog().queryByLabelText('Item 1')).not.toBeInTheDocument()
    })

    it('asks for what is missing, and saves nothing', async () => {
      const { api, user } = await open()
      await openAdd(user)

      await press(user, 'Create order')

      expect(field('Client')).toHaveAccessibleDescription('Client is required.')
      expect(field('Ship to')).toHaveAccessibleDescription('Ship to is required.')
      expect(field('Requested delivery')).toHaveAccessibleDescription('Requested delivery is required.')
      expect(dialog().getByText('Add at least one item.')).toBeInTheDocument()
      expect(api.saves).toEqual([])
    })

    it('asks for a quantity, and refuses the same item twice', async () => {
      const { api, user } = await open()
      await openAdd(user)
      await fillIn(user)
      await user.clear(field('Quantity 1'))
      await press(user, 'Create order')
      expect(field('Quantity 1')).toHaveAccessibleDescription('Enter a quantity of 1 or more.')

      await user.type(field('Quantity 1'), '2')
      await press(user, 'Add item')
      await user.selectOptions(field('Item 2'), '7')
      await user.type(field('Quantity 2'), '1')
      await press(user, 'Create order')

      expect(field('Item 2')).toHaveAccessibleDescription('This item is already on the order.')
      expect(api.saves).toEqual([])
    })

    it('adds a shipping address on the spot, and chooses it', async () => {
      const { api, user } = await open()
      await openAdd(user)
      await user.selectOptions(field('Client'), MAPLE)

      await press(user, 'Add shipping address')
      await user.type(field('Nickname'), 'Store 30')
      await user.type(field('Address'), '9 Elm Rd')
      await user.type(field('City'), 'Bend')
      await user.selectOptions(field('State'), 'OR')
      await user.type(field('ZIP code'), '97701')
      await press(user, 'Save address')

      await waitFor(() => expect(field('Ship to')).toHaveValue('a-new'))
      expect(api.saves).toEqual([
        {
          method: 'POST',
          path: '/shipping-addresses',
          body: { clientId: MAPLE, nickname: 'Store 30', address: '9 Elm Rd', city: 'Bend', state: 'OR', zip: '97701' },
        },
      ])
    })

    it('asks which client before offering to add an address', async () => {
      const { user } = await open()
      await openAdd(user)

      expect(dialog().getByRole('button', { name: 'Add shipping address' })).toBeDisabled()
    })

    it('offers "Create new client instead", and the client made can be chosen', async () => {
      const { api, user } = await open({}, customerService)
      await openAdd(user)

      await press(user, 'Create new client instead')
      await screen.findByRole('dialog', { name: 'Add client' })
      const client = within(screen.getByRole('dialog', { name: 'Add client' }))
      const entries: Record<string, string> = {
        'Client name': 'Summit Hardware',
        Address: '9 Ridge Rd',
        City: 'Reno',
        'ZIP code': '89502',
        'Contact person': 'Noreen C',
        'Contact email': 'noreen@summit.test',
        'Contact phone': '555-0142',
      }
      for (const [label, value] of Object.entries(entries)) await user.type(client.getByLabelText(new RegExp(`^${label}`)), value)
      await user.selectOptions(client.getByLabelText(/^State/), 'NV')
      await user.click(client.getByRole('button', { name: 'Add client' }))

      await waitFor(() => expect(screen.getByRole('dialog', { name: 'Add order' })).toBeInTheDocument())
      expect(api.saves.some((save) => save.path === '/clients')).toBe(true)
      await waitFor(() => expect(field('Client')).toHaveValue('c-new'))
    })

    it('does not offer "Create new client instead" to a role that may not add clients', async () => {
      const { user } = await open({}, dispatcher)
      await openAdd(user)

      expect(dialog().queryByRole('button', { name: 'Create new client instead' })).not.toBeInTheDocument()
    })

    it('shows New client on the page for the roles that may add clients', async () => {
      await open({}, customerService)
      expect(screen.getByRole('button', { name: 'New client' })).toBeInTheDocument()
    })

    it('given the save fails, says so and keeps what was entered', async () => {
      const { api, user } = await open()
      await openAdd(user)
      await fillIn(user)
      api.failNextSave(500)

      await press(user, 'Create order')

      expect(await dialog().findByRole('alert')).toHaveTextContent(/could not save/i)
      expect(field('Quantity 1')).toHaveValue('24')
    })
  })
})
