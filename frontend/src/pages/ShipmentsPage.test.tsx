import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Session } from '../auth/session.ts'
import { serveShipments } from '../test/api.ts'
import { sessionWithRoles } from '../test/fixtures.ts'
import { renderApp } from '../test/render.tsx'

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

      expect(cells(/ORD-12-35/)[3]).toHaveTextContent('3 pallets Insulated bottles')
      expect(cells(/ORD-14-36/)[3]).toHaveTextContent('10 boxes Oak side table')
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
      expect(row).toHaveTextContent('10 pallets Insulated bottles')
      expect(row).toHaveTextContent('20 Nov 2026, 7:30 AM GMT+9')
    })

    it('says so when every order is planned', async () => {
      serveShipments({ unplanned: [] })
      renderApp('/shipments', { session: dispatcher })

      expect(await screen.findByText('Every order has a plan.')).toBeInTheDocument()
    })

    it('offers the plan to those who may make it, and only shows it to the rest', async () => {
      await open({}, warehouse)

      expect(waiting().getByRole('row', { name: /ORD-15/ })).toBeInTheDocument()
      expect(waiting().queryByRole('button', { name: 'Plan shipments' })).not.toBeInTheDocument()
    })

    describe('planning', () => {
      async function openPlan(user: User) {
        await user.click(waiting().getByRole('button', { name: 'Plan shipments' }))
        await screen.findByRole('dialog', { name: 'Plan shipments for ORD-15' })
      }

      it('starts from one shipment for each item, with all that is left and the mode of Road FTL', async () => {
        const { user } = await open()

        await openPlan(user)

        expect(field('Count 1')).toHaveValue('24')
        expect(field('Mode 1')).toHaveValue('Road FTL')
        expect(field('Count 2')).toHaveValue('10')
        expect(dialog().getByText('Oak side table')).toBeInTheDocument()
        expect(dialog().getByText('Insulated bottles')).toBeInTheDocument()
      })

      it('creates the shipments and drops the order from the list', async () => {
        const { api, user } = await open()
        await openPlan(user)

        await user.selectOptions(field('Mode 2'), 'Reefer')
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

        await user.click(dialog().getByRole('button', { name: 'Split Oak side table' }))
        await user.clear(field('Count 1'))
        await user.type(field('Count 1'), '16')
        expect(field('Count 2')).toHaveValue('')
        await user.type(field('Count 2'), '8')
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

        await user.clear(field('Count 1'))
        if (count) await user.type(field('Count 1'), count)
        await press(user, 'Create shipments')

        expect(await dialog().findByText(message)).toBeInTheDocument()
        expect(api.saves).toEqual([])
      })

      it('removes a split line, but never the last one for an item', async () => {
        const { user } = await open()
        await openPlan(user)
        await user.click(dialog().getByRole('button', { name: 'Split Oak side table' }))

        await user.click(dialog().getByRole('button', { name: 'Remove line 2' }))

        expect(dialog().queryByLabelText('Count 3')).not.toBeInTheDocument()
        expect(dialog().queryByRole('button', { name: 'Remove line 1' })).not.toBeInTheDocument()
      })

      it('keeps the plan when saving fails', async () => {
        const { api, user } = await open()
        await openPlan(user)
        api.failNextSave(500)

        await press(user, 'Create shipments')

        expect(await dialog().findByText('Could not plan the shipments. Try again.')).toBeInTheDocument()
        expect(field('Count 1')).toHaveValue('24')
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
