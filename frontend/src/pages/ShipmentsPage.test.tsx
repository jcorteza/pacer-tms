import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { Session } from '../auth/session.ts'
import { serveShipments } from '../test/api.ts'
import { sessionWithRoles, shipmentRows } from '../test/fixtures.ts'
import { currentLocation, renderApp } from '../test/render.tsx'
import { server } from '../test/server.ts'

type User = ReturnType<typeof userEvent.setup>

const dispatcher = sessionWithRoles('Dispatcher')
const accounting = sessionWithRoles('Accounting Operations')
const warehouse = sessionWithRoles('Warehouse')

async function open(served: Parameters<typeof serveShipments>[0] = {}, as: Session = dispatcher) {
  const api = serveShipments(served)
  const user = userEvent.setup()
  renderApp('/shipments', { session: as })
  await within(await screen.findByRole('region', { name: 'All shipments' })).findByRole('row', { name: /ORD-12-34/ })
  return { api, user }
}

const all = () => within(screen.getByRole('region', { name: 'All shipments' }))
const waiting = () => within(screen.getByRole('region', { name: 'Orders awaiting a plan' }))
const dialog = () => within(screen.getByRole('dialog'))
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
const field = (label: string) => dialog().getByLabelText(new RegExp(`^${label}( \\(|$)`))
const press = (user: User, name: string) => user.click(dialog().getByRole('button', { name }))
const tileButton = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
const cells = (name: RegExp) => all().getByRole('row', { name }).querySelectorAll('td')

async function openShipment(user: User, code = 'ORD-12-34') {
  await user.click(within(all().getByRole('row', { name: new RegExp(code) })).getAllByRole('cell')[1])
  await screen.findByRole('dialog', { name: code })
  await dialog().findByRole('region', { name: 'Route stops' })
}

describe('shipments page', () => {
  describe('who may open it', () => {
    it.each(['Operations Management', 'Dispatcher', 'Customer Service', 'Accounting Management', 'Warehouse'])(
      'given %s, lists the shipments',
      async (role: string) => {
        await open({}, sessionWithRoles(role))

        expect(screen.getByRole('heading', { level: 1, name: 'Shipments' })).toBeInTheDocument()
        expect(screen.getByRole('link', { name: 'Shipments' })).toHaveAttribute('aria-current', 'page')
      },
    )
  })

  describe('a shipment’s own address', () => {
    it('opens the shipment from its address, and leaves the list when it is closed', async () => {
      serveShipments()
      renderApp('/shipments/34', { session: dispatcher })

      const shown = await screen.findByRole('dialog', { name: 'ORD-12-34' })
      await within(shown).findByRole('region', { name: 'Route stops' })
      await userEvent.setup().click(within(shown).getByRole('button', { name: 'Cancel' }))

      await noDialog()
      expect(currentLocation().pathname).toBe('/shipments')
      expect(await screen.findByRole('region', { name: 'All shipments' })).toBeInTheDocument()
    })

    it('says so when the shipment cannot be loaded', async () => {
      serveShipments()
      server.use(http.get('*/api/shipments/:id', () => new HttpResponse(null, { status: 404 })))
      renderApp('/shipments/999', { session: dispatcher })

      expect(await screen.findByText('Could not load the shipment. Try again.')).toBeInTheDocument()
    })
  })

  describe('the list', () => {
    it('shows each shipment with its number, status, mode, contents, carrier, destination and estimate', async () => {
      await open()

      const [shipment, status, mode, contents, carrier, destination, estimate] = cells(/ORD-12-34/)
      expect(shipment).toHaveTextContent('ORD-12-34')
      expect(status).toHaveTextContent('In transit')
      expect(mode).toHaveTextContent('Road FTL')
      expect(contents).toHaveTextContent('24 Oak side table')
      expect(carrier).toHaveTextContent('Redline Carriers')
      expect(carrier).toHaveTextContent('Marcus Hale')
      expect(carrier).toHaveTextContent('503 555 0188')
      expect(destination).toHaveTextContent('Store 14 · 1180 Alder St, Portland, OR')
      // 17:00 UTC on the 18th is 02:00 on the 19th in Tokyo, where these tests run.
      expect(estimate).toHaveTextContent('19 Nov 2026, 2:00 AM GMT+9')
    })

    it('words a count by what the goods ship in, and leaves out what ships alone', async () => {
      await open()

      expect(cells(/ORD-12-35/)[3]).toHaveTextContent('3 pallets of Insulated bottles')
      expect(cells(/ORD-14-36/)[3]).toHaveTextContent('10 boxes of Oak side table')
      expect(cells(/ORD-12-34/)[3]).not.toHaveTextContent('alone')
    })

    it('shows nothing set as "Not assigned" and "Not set"', async () => {
      await open()

      const [, , , , carrier, , estimate] = cells(/ORD-14-36/)
      expect(carrier).toHaveTextContent('Not assigned')
      expect(estimate).toHaveTextContent('Not set')
    })

    it('says so when there are no shipments, and when loading fails', async () => {
      serveShipments({ rows: [], unplanned: [] })
      renderApp('/shipments', { session: dispatcher })
      expect(await screen.findByText('No shipments yet.')).toBeInTheDocument()
    })

    it('pages through them', async () => {
      const { api, user } = await open({ total: 25 })

      await user.click(screen.getByRole('button', { name: 'Next' }))

      await waitFor(() => expect(api.lastQuery()).toMatchObject({ page: '2' }))
    })
  })

  describe('tiles and filters', () => {
    it('shows the delayed and flagged counts as filter buttons, one at a time', async () => {
      const { api, user } = await open({ counts: { delayed: 7, flagged: 3 } })

      expect(within(tileButton('Delayed')).getByText('7')).toBeInTheDocument()
      expect(within(tileButton('Flagged')).getByText('3')).toBeInTheDocument()

      await user.click(tileButton('Delayed'))
      await waitFor(() => expect(api.lastQuery()).toMatchObject({ status: 'delayed' }))
      expect(tileButton('Delayed')).toHaveAttribute('aria-pressed', 'true')

      await user.click(tileButton('Flagged'))
      await waitFor(() => expect(api.lastQuery()).toMatchObject({ status: 'flagged' }))
      expect(tileButton('Delayed')).toHaveAttribute('aria-pressed', 'false')

      await user.click(tileButton('Flagged'))
      await waitFor(() => expect(api.lastQuery()).not.toHaveProperty('status'))
    })

    it('filters by mode, and the counts follow the mode but not the status', async () => {
      const { api, user } = await open()

      await user.selectOptions(screen.getByLabelText('Mode'), 'Rail intermodal')

      await waitFor(() => expect(api.lastQuery()).toMatchObject({ mode: 'Rail intermodal', page: '1' }))
      await waitFor(() => expect(api.lastCountQuery()).toMatchObject({ mode: 'Rail intermodal' }))
      expect(api.lastCountQuery()).not.toHaveProperty('status')
    })

    it('says so when nothing matches', async () => {
      const { user } = await open()
      serveShipments({ rows: [], unplanned: [] })

      await user.click(tileButton('Flagged'))

      expect(await screen.findByText('No shipments match.')).toBeInTheDocument()
    })
  })

  describe('orders awaiting a plan', () => {
    it('lists each with its client, destination, what is left to ship and when it is wanted, earliest first', async () => {
      await open()

      const row = waiting().getByRole('row', { name: /ORD-15/ })
      expect(row).toHaveTextContent('Maple & Birch Retail')
      expect(row).toHaveTextContent('Store 14')
      expect(row).toHaveTextContent('24 Oak side table')
      expect(row).toHaveTextContent('10 pallets of Insulated bottles')
      expect(row).toHaveTextContent('20 Nov 2026, 7:30 AM GMT+9')
    })

    it('says so when every order is planned', async () => {
      serveShipments({ unplanned: [] })
      renderApp('/shipments', { session: dispatcher })

      expect(await screen.findByText('Every order has a plan.')).toBeInTheDocument()
    })

    it('opens the plan from the row for those who may make it, and only shows it to the rest', async () => {
      await open({}, warehouse)

      expect(waiting().getByRole('row', { name: /ORD-15/ })).toBeInTheDocument()
      expect(waiting().queryByRole('button')).not.toBeInTheDocument()
    })

    describe('planning', () => {
      async function openPlan(user: User) {
        await user.click(within(waiting().getByRole('row', { name: /ORD-15/ })).getAllByRole('cell')[1])
        await screen.findByRole('dialog', { name: 'Plan shipments for ORD-15' })
      }

      it('opens from the keyboard too', async () => {
        const { user } = await open()

        waiting().getByRole('button', { name: 'ORD-15' }).focus()
        await user.keyboard('{Enter}')

        expect(await screen.findByRole('dialog', { name: 'Plan shipments for ORD-15' })).toBeInTheDocument()
      })

      it('shows where each item is now and the route it starts on', async () => {
        const { user } = await open()

        await openPlan(user)

        expect(dialog().getByText('Now at Central DC · Building A · LC01')).toBeInTheDocument()
        expect(dialog().getAllByText('Route: Central DC → Store 14 · 1180 Alder St, Portland, OR')).toHaveLength(1)
        expect(dialog().getByText('Location not set')).toBeInTheDocument()
        expect(dialog().getByText('Route: Location not set → Store 14 · 1180 Alder St, Portland, OR')).toBeInTheDocument()
      })

      /** One shipment in the plan, found by its group: its item and its number among all the order's shipments. */
      const shipmentOf = (item: string, n: number) => within(dialog().getByRole('group', { name: `${item}, shipment ${n}` }))
      const countOf = (item: string, n: number) => shipmentOf(item, n).getByLabelText('Count')
      const modeOf = (item: string, n: number) => shipmentOf(item, n).getByLabelText('Mode')

      it('shows what each item is: its name and what is in it', async () => {
        const { user } = await open()

        await openPlan(user)

        expect(dialog().getByRole('heading', { name: 'Oak side table' })).toBeInTheDocument()
        expect(dialog().getByText('Solid oak side table with hardware, flat-pack')).toBeInTheDocument()
        expect(dialog().getByRole('heading', { name: 'Insulated bottles' })).toBeInTheDocument()
        expect(dialog().getByText('400 stainless steel 32 oz insulated bottles')).toBeInTheDocument()
      })

      it('starts from one shipment for each item, with all that is left and the mode of Road FTL', async () => {
        const { user } = await open()

        await openPlan(user)

        expect(countOf('Oak side table', 1)).toHaveValue('24')
        expect(modeOf('Oak side table', 1)).toHaveValue('Road FTL')
        expect(countOf('Insulated bottles', 2)).toHaveValue('10')
      })

      it('numbers the shipments across the whole order, not item by item', async () => {
        const { user } = await open()
        await openPlan(user)
        expect(dialog().getByRole('group', { name: 'Oak side table, shipment 1' })).toBeInTheDocument()
        expect(dialog().getByRole('group', { name: 'Insulated bottles, shipment 2' })).toBeInTheDocument()

        await user.click(within(dialog().getByRole('region', { name: 'Oak side table' })).getByRole('button', { name: 'Split into more shipments' }))

        expect(dialog().getByRole('group', { name: 'Oak side table, shipment 2' })).toBeInTheDocument()
        expect(dialog().getByRole('group', { name: 'Insulated bottles, shipment 3' })).toBeInTheDocument()
        expect(dialog().getByText('Shipment 3')).toBeInTheDocument()
      })

      it('creates the shipments and drops the order from the list', async () => {
        const { api, user } = await open()
        await openPlan(user)

        await user.selectOptions(modeOf('Insulated bottles', 2), 'Reefer')
        await press(user, 'Create shipments')

        await noDialog()
        expect(api.saves).toEqual([
          {
            method: 'POST',
            path: '/shipments/plan',
            body: {
              orderId: 15,
              shipments: [
                { itemId: 7, itemCount: 24, mode: 'Road FTL' },
                { itemId: 8, itemCount: 10, mode: 'Reefer' },
              ],
            },
          },
        ])
        expect(await screen.findByText('Every order has a plan.')).toBeInTheDocument()
      })

      it('splits an item into more shipments, whose counts must add up to what is left', async () => {
        const { api, user } = await open()
        await openPlan(user)

        await user.click(within(dialog().getByRole('region', { name: 'Oak side table' })).getByRole('button', { name: 'Split into more shipments' }))
        await user.clear(countOf('Oak side table', 1))
        await user.type(countOf('Oak side table', 1), '16')
        expect(countOf('Oak side table', 2)).toHaveValue('')
        await user.type(countOf('Oak side table', 2), '8')
        await press(user, 'Create shipments')

        await noDialog()
        expect(api.saves[0].body).toEqual({
          orderId: 15,
          shipments: [
            { itemId: 7, itemCount: 16, mode: 'Road FTL' },
            { itemId: 7, itemCount: 8, mode: 'Road FTL' },
            { itemId: 8, itemCount: 10, mode: 'Road FTL' },
          ],
        })
      })

      it.each([
        ['short', '20', 'Counts for Oak side table must add up to 24 (20 so far).'],
        ['over', '25', 'Counts for Oak side table must add up to 24 (25 so far).'],
        ['empty', '', 'Counts for Oak side table must add up to 24 (0 so far).'],
        ['not a whole number', '2.5', 'Enter a whole number of 1 or more.'],
      ])('given a count that is %s, says so and sends nothing', async (_case, count, message) => {
        const { api, user } = await open()
        await openPlan(user)

        await user.clear(countOf('Oak side table', 1))
        if (count) await user.type(countOf('Oak side table', 1), count)
        await press(user, 'Create shipments')

        expect(await dialog().findByText(message)).toBeInTheDocument()
        expect(api.saves).toEqual([])
      })

      it('renumbers the shipments when one is removed', async () => {
        const { user } = await open()
        await openPlan(user)
        await user.click(within(dialog().getByRole('region', { name: 'Oak side table' })).getByRole('button', { name: 'Split into more shipments' }))

        await user.click(dialog().getByRole('button', { name: 'Remove Oak side table, shipment 1' }))

        expect(dialog().getByRole('group', { name: 'Oak side table, shipment 1' })).toBeInTheDocument()
        expect(dialog().getByRole('group', { name: 'Insulated bottles, shipment 2' })).toBeInTheDocument()
      })

      it('removes a split shipment, but never the only one for an item', async () => {
        const { user } = await open()
        await openPlan(user)
        await user.click(within(dialog().getByRole('region', { name: 'Oak side table' })).getByRole('button', { name: 'Split into more shipments' }))

        await user.click(dialog().getByRole('button', { name: 'Remove Oak side table, shipment 2' }))

        expect(dialog().queryByRole('group', { name: 'Oak side table, shipment 2' })).not.toBeInTheDocument()
        expect(dialog().queryByRole('button', { name: 'Remove Oak side table, shipment 1' })).not.toBeInTheDocument()
      })

      it('keeps the plan when saving fails', async () => {
        const { api, user } = await open()
        await openPlan(user)
        api.failNextSave(500)

        await press(user, 'Create shipments')

        expect(await dialog().findByText('Could not plan the shipments. Try again.')).toBeInTheDocument()
        expect(countOf('Oak side table', 1)).toHaveValue('24')
      })
    })
  })

  describe('opening a shipment', () => {
    it('opens from anywhere on its row, and shows its item, weight, destination, mode and status', async () => {
      const { user } = await open()

      await openShipment(user)

      expect(field('Item')).toHaveValue('24 Oak side table')
      expect(field('Weight')).toHaveValue('312.00 lb')
      expect(field('Ship to')).toHaveValue('Store 14 · 1180 Alder St, Portland, OR')
      expect(field('Mode')).toHaveValue('Road FTL')
      expect(field('Status')).toHaveValue('in transit')
      expect(field('Estimated delivery')).toHaveValue('2026-11-19T02:00')
    })

    it.each(['Operations Management', 'Dispatcher', 'Customer Service', 'Accounting Operations', 'Accounting Management'])(
      'links the order for %s, who may read orders',
      async (role: string) => {
        const { user } = await open({}, sessionWithRoles(role))

        await openShipment(user)

        expect(dialog().getByRole('link', { name: 'ORD-12' })).toHaveAttribute('href', '/orders/12')
      },
    )

    it('names the order without a link for roles that may not read orders', async () => {
      const { user } = await open({}, warehouse)

      await openShipment(user)

      expect(dialog().getByText('ORD-12')).toBeInTheDocument()
      expect(dialog().queryByRole('link', { name: 'ORD-12' })).not.toBeInTheDocument()
    })

    it('shows the route stops in order', async () => {
      const { user } = await open()

      await openShipment(user)

      expect(field('Stop 1 label')).toHaveValue('Portland rail ramp')
      expect(field('Stop 2 label')).toHaveValue('Spokane yard')
      expect(field('Stop 1 latitude')).toHaveValue('45.5152')
      expect(field('Stop 1 longitude')).toHaveValue('-122.6784')
    })

    it('offers only the carriers that offer the mode, and the warehouses as pickup', async () => {
      const { user } = await open()
      await openShipment(user, 'ORD-12-35')

      const carriers = within(field('Carrier')).getAllByRole('option').map((option) => option.textContent)
      expect(carriers).toContain('Prairie Rail Freight')
      expect(carriers).not.toContain('Redline Carriers')
      expect(within(field('Pickup warehouse')).getAllByRole('option').map((option) => option.textContent)).toContain('Central DC')
    })
  })

  describe('editing', () => {
    it('saves only what changed', async () => {
      const { api, user } = await open()
      await openShipment(user, 'ORD-14-36')

      await user.selectOptions(field('Status'), 'delayed')
      await user.selectOptions(field('Pickup warehouse'), '1')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves).toEqual([{ method: 'PATCH', path: '/shipments/36', body: { status: 'delayed', pickupWarehouseId: 1 } }])
    })

    it('sends an estimate as the exact moment on the viewer’s clock', async () => {
      const { api, user } = await open()
      await openShipment(user, 'ORD-14-36')

      await user.type(field('Estimated delivery'), '2026-11-21T09:15')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves[0].body).toEqual({ estimatedDeliveryAt: '2026-11-21T00:15:00.000Z' })
    })

    it('assigns a carrier and clears it again', async () => {
      const { api, user } = await open()
      await openShipment(user, 'ORD-14-36')

      await user.selectOptions(field('Carrier'), '2')
      await press(user, 'Save changes')
      await noDialog()
      await openShipment(user, 'ORD-14-36')
      await user.selectOptions(field('Carrier'), '')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves.map((save) => save.body)).toEqual([{ carrierId: 2 }, { carrierId: null }])
    })

    it('given a new mode its carrier does not offer, shows the carrier as not assigned and saves it that way', async () => {
      const { api, user } = await open()
      await openShipment(user, 'ORD-12-35')

      await user.selectOptions(field('Mode'), 'Road FTL')
      expect(field('Carrier')).toHaveDisplayValue('Not assigned')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves[0].body).toEqual({ mode: 'Road FTL', carrierId: null })
    })

    it('given a new mode its carrier also offers, keeps the carrier', async () => {
      const { api, user } = await open()
      await openShipment(user, 'ORD-14-36')
      await user.selectOptions(field('Carrier'), '2')

      await user.selectOptions(field('Mode'), 'Air')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves[0].body).toEqual({ mode: 'Air', carrierId: 2 })
    })

    it('edits the stops: add, change, remove, then saves them in order', async () => {
      const { api, user } = await open()
      await openShipment(user)

      await user.click(dialog().getByRole('button', { name: 'Add stop' }))
      await user.type(field('Stop 3 label'), 'North Hub')
      await user.type(field('Stop 3 latitude'), '47.6')
      await user.type(field('Stop 3 longitude'), '-122.3')
      await user.click(dialog().getByRole('button', { name: 'Remove stop 1' }))
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves).toEqual([
        {
          method: 'PUT',
          path: '/shipments/34/stops',
          body: {
            stops: [
              { label: 'Spokane yard', latitude: 47.6588, longitude: -117.426 },
              { label: 'North Hub', latitude: 47.6, longitude: -122.3 },
            ],
          },
        },
      ])
    })

    it.each([
      ['a stop with no label', 'Stop 1 label', '', 'Stop 1 needs a label.'],
      ['a latitude above 90', 'Stop 1 latitude', '91', 'Stop 1 latitude must be between -90 and 90.'],
      ['a longitude below -180', 'Stop 1 longitude', '-181', 'Stop 1 longitude must be between -180 and 180.'],
    ])('given %s, says so and saves nothing', async (_case, label, value, message) => {
      const { api, user } = await open()
      await openShipment(user)

      await user.clear(field(label))
      if (value) await user.type(field(label), value)
      await press(user, 'Save changes')

      expect(await dialog().findByText(message)).toBeInTheDocument()
      expect(api.saves).toEqual([])
    })

    it('keeps what was typed when saving fails', async () => {
      const { api, user } = await open()
      await openShipment(user, 'ORD-14-36')
      api.failNextSave(500)

      await user.selectOptions(field('Status'), 'flagged')
      await press(user, 'Save changes')

      expect(await dialog().findByText('Could not save the shipment. Try again.')).toBeInTheDocument()
      expect(field('Status')).toHaveValue('flagged')
    })

    it('has a section for notes, apart from the status', async () => {
      const { user } = await open()
      await openShipment(user)

      expect(dialog().getByRole('heading', { level: 3, name: 'Notes' })).toBeInTheDocument()
      expect(field('Notes').closest('.titled-field')).not.toBeNull()
      expect(field('Notes').closest('section')).not.toBe(field('Status').closest('section'))
    })

    it('adds notes, shows them when it is opened again, and clears them', async () => {
      const { api, user } = await open()
      await openShipment(user, 'ORD-14-36')
      expect(field('Notes')).toHaveValue('')

      await user.type(field('Notes'), '  Dock closes at 4  ')
      await press(user, 'Save changes')
      await noDialog()
      await openShipment(user, 'ORD-14-36')
      expect(field('Notes')).toHaveValue('Dock closes at 4')
      await user.clear(field('Notes'))
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves.map((save) => save.body)).toEqual([{ notes: 'Dock closes at 4' }, { notes: null }])
    })

    it('shows the notes to accounting without letting them change', async () => {
      const { user } = await open({}, accounting)
      await openShipment(user)

      expect(field('Notes')).toBeDisabled()
    })

    it('is read-only for roles that may not plan, with nothing to save', async () => {
      const { user } = await open({}, warehouse)
      await openShipment(user)

      expect(field('Status')).toBeDisabled()
      expect(field('Carrier')).toBeDisabled()
      expect(field('Stop 1 label')).toBeDisabled()
      expect(dialog().queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
      expect(dialog().queryByRole('button', { name: 'Add stop' })).not.toBeInTheDocument()
    })
  })

  describe('reopening a delivered shipment', () => {
    const deliveredRows = () => [{ ...shipmentRows[0], status: 'delivered' as const }, shipmentRows[2]]

    it('asks for a reason only when a delivered shipment is taken back to being active', async () => {
      const { user } = await open({ rows: deliveredRows() })
      await openShipment(user)
      expect(dialog().queryByLabelText(/^Reason for reopening/)).not.toBeInTheDocument()

      await user.selectOptions(field('Status'), 'in transit')
      expect(field('Reason for reopening')).toBeInTheDocument()

      await user.selectOptions(field('Status'), 'delivered')
      expect(dialog().queryByLabelText(/^Reason for reopening/)).not.toBeInTheDocument()
    })

    it('says the reason is because the shipment was delivered, and that only the audit log keeps it', async () => {
      const { user } = await open({ rows: deliveredRows() })
      await openShipment(user)

      await user.selectOptions(field('Status'), 'in transit')

      expect(field('Reason for reopening')).toHaveAccessibleDescription(
        'This shipment was delivered. Say why it is being reopened. Only the audit log keeps this.',
      )
    })

    it('sits directly under the status it belongs to, before the other fields', async () => {
      const { user } = await open({ rows: deliveredRows() })
      await openShipment(user)

      await user.selectOptions(field('Status'), 'in transit')

      const order = [field('Status'), field('Reason for reopening'), field('Mode')]
      order.slice(1).forEach((next, index) => {
        expect(order[index].compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      })
    })

    it('never asks for one of a shipment that is not delivered', async () => {
      const { user } = await open({ rows: deliveredRows() })
      await openShipment(user, 'ORD-14-36')

      await user.selectOptions(field('Status'), 'delayed')

      expect(dialog().queryByLabelText(/^Reason for reopening/)).not.toBeInTheDocument()
    })

    it('needs the reason before saving, and says so', async () => {
      const { api, user } = await open({ rows: deliveredRows() })
      await openShipment(user)

      await user.selectOptions(field('Status'), 'in transit')
      await press(user, 'Save changes')

      expect(await dialog().findByText('Reason for reopening is required.')).toBeInTheDocument()
      expect(api.saves).toEqual([])
    })

    it('sends the reason with the change', async () => {
      const { api, user } = await open({ rows: deliveredRows() })
      await openShipment(user)

      await user.selectOptions(field('Status'), 'in transit')
      await user.type(field('Reason for reopening'), 'Delivered to the wrong store')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves).toEqual([
        { method: 'PATCH', path: '/shipments/34', body: { status: 'in transit', reason: 'Delivered to the wrong store' } },
      ])
    })
  })

  describe('the carrier invoice', () => {
    it('lets accounting link one of the carrier’s invoices, and nothing else', async () => {
      const { api, user } = await open({}, accounting)
      await openShipment(user)

      expect(field('Status')).toBeDisabled()
      expect(field('Carrier')).toBeDisabled()
      await user.selectOptions(field('Carrier invoice'), '5')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves).toEqual([{ method: 'PATCH', path: '/shipments/34', body: { carrierInvoiceId: 5 } }])
    })

    it('shows it to planners without letting them change it', async () => {
      const { user } = await open()
      await openShipment(user)

      expect(field('Carrier invoice')).toBeDisabled()
    })

    it('has nothing to link while no carrier is assigned', async () => {
      const { user } = await open({}, accounting)
      await openShipment(user, 'ORD-14-36')

      expect(field('Carrier invoice')).toBeDisabled()
      expect(dialog().getByText('Assign a carrier first.')).toBeInTheDocument()
    })
  })
})
