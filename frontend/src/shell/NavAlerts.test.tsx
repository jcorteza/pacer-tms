import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serveAlerts, serveFinancials, serveOrders, serveShipments } from '../test/api.ts'
import { operationsManagerSession, sessionWithRoles } from '../test/fixtures.ts'
import { renderApp } from '../test/render.tsx'

const FIVE_MINUTES = 5 * 60_000

const primaryNav = () => screen.getByRole('navigation', { name: 'Primary' })
const dot = (link: HTMLElement) => link.querySelector('.nav-dot')
const asked = (alerts: ReturnType<typeof serveAlerts>, count: number) => waitFor(() => expect(alerts.requests.count).toBe(count))

// Only the timers the page polls with are faked, so typing, requests and waiting for them still work.
beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] }))
afterEach(() => vi.useRealTimers())

describe('nav alerts', () => {
  describe('what shows', () => {
    it('puts a dot on each of Financials, Shipments and Orders that has something needing attention, and says so in its name', async () => {
      serveAlerts({ financials: 2, shipments: 1, orders: 4 })
      renderApp('/', { session: operationsManagerSession })

      for (const page of ['Financials', 'Shipments', 'Orders']) {
        expect(await within(primaryNav()).findByRole('link', { name: `${page}, needs attention` })).toBeInTheDocument()
      }
    })

    it('shows no dot, and the plain name, for a page with nothing needing attention', async () => {
      const alerts = serveAlerts({ financials: 0, shipments: 3, orders: 0 })
      renderApp('/', { session: operationsManagerSession })
      await asked(alerts, 1)

      expect(await within(primaryNav()).findByRole('link', { name: 'Shipments, needs attention' })).toBeInTheDocument()
      for (const page of ['Financials', 'Orders']) {
        const link = within(primaryNav()).getByRole('link', { name: page })
        expect(dot(link)).toBeNull()
      }
    })

    it('is a dot, with no number in it', async () => {
      serveAlerts({ shipments: 12 })
      renderApp('/', { session: operationsManagerSession })

      const link = await within(primaryNav()).findByRole('link', { name: 'Shipments, needs attention' })

      expect(dot(link)).toBeInTheDocument()
      expect(dot(link)).toHaveTextContent('')
      expect(link).not.toHaveTextContent('12')
    })

    it('shows it on the collapsed rail and on the expanded one, beside the label', async () => {
      serveAlerts({ orders: 1 })
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderApp('/', { session: operationsManagerSession })
      const collapsed = await within(primaryNav()).findByRole('link', { name: 'Orders, needs attention' })
      expect(dot(collapsed)).toBeInTheDocument()

      await user.click(within(primaryNav()).getByRole('button', { name: 'Expand navigation' }))

      const expanded = within(primaryNav()).getByRole('link', { name: 'Orders, needs attention' })
      expect(dot(expanded)).toBeInTheDocument()
      expect(expanded).toHaveTextContent('Orders')
    })

    it('marks only the three pages, never another', async () => {
      serveAlerts({ financials: 1, shipments: 1, orders: 1 })
      renderApp('/', { session: operationsManagerSession })
      await within(primaryNav()).findByRole('link', { name: 'Orders, needs attention' })

      const dotted = within(primaryNav()).getAllByRole('link').filter((link) => dot(link))

      expect(dotted.map((link) => link.getAttribute('aria-label'))).toEqual([
        'Financials, needs attention',
        'Shipments, needs attention',
        'Orders, needs attention',
      ])
    })

    it('follows what the server says a role may see: a Warehouse user gets Shipments and nothing else', async () => {
      serveAlerts({ shipments: 2 })
      renderApp('/', { session: sessionWithRoles('Warehouse') })

      expect(await within(primaryNav()).findByRole('link', { name: 'Shipments, needs attention' })).toBeInTheDocument()
      expect(within(primaryNav()).getAllByRole('link').filter((link) => dot(link))).toHaveLength(1)
    })

    it('shows the dot to Operations Management on Financials, though it can only read it', async () => {
      serveAlerts({ financials: 1 })
      renderApp('/', { session: operationsManagerSession })

      expect(await within(primaryNav()).findByRole('link', { name: 'Financials, needs attention' })).toBeInTheDocument()
    })

    it('takes the dot away when the count falls to zero', async () => {
      const alerts = serveAlerts({ shipments: 1 })
      renderApp('/', { session: operationsManagerSession })
      await within(primaryNav()).findByRole('link', { name: 'Shipments, needs attention' })

      alerts.set({ shipments: 0 })
      await act(() => vi.advanceTimersByTimeAsync(FIVE_MINUTES))

      expect(await within(primaryNav()).findByRole('link', { name: 'Shipments' })).toBeInTheDocument()
    })
  })

  describe('when it asks', () => {
    it('asks when the app opens, and not before anyone is signed in', async () => {
      const alerts = serveAlerts({})
      renderApp('/login', { session: null })
      await act(() => vi.advanceTimersByTimeAsync(FIVE_MINUTES * 2))
      expect(alerts.requests.count).toBe(0)
    })

    it('asks once on opening, then every five minutes, and not sooner', async () => {
      const alerts = serveAlerts({})
      renderApp('/', { session: operationsManagerSession })
      await asked(alerts, 1)

      await act(() => vi.advanceTimersByTimeAsync(FIVE_MINUTES - 1000))
      expect(alerts.requests.count).toBe(1)
      await act(() => vi.advanceTimersByTimeAsync(1000))
      await asked(alerts, 2)
      await act(() => vi.advanceTimersByTimeAsync(FIVE_MINUTES))
      await asked(alerts, 3)
    })

    it('does not ask while the tab is hidden, and asks as soon as it is shown again', async () => {
      const alerts = serveAlerts({})
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      renderApp('/', { session: operationsManagerSession })
      await act(() => vi.advanceTimersByTimeAsync(FIVE_MINUTES * 3))
      expect(alerts.requests.count).toBeLessThanOrEqual(1)
      const before = alerts.requests.count

      visibility.mockReturnValue('visible')
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })

      await asked(alerts, before + 1)
      visibility.mockRestore()
    })

    it('asks again when the window regains focus', async () => {
      const alerts = serveAlerts({})
      renderApp('/', { session: operationsManagerSession })
      await asked(alerts, 1)

      act(() => {
        window.dispatchEvent(new Event('focus'))
      })

      await asked(alerts, 2)
    })

    it('keeps the dots it had when a refresh fails, and says nothing', async () => {
      const alerts = serveAlerts({ orders: 2 })
      renderApp('/', { session: operationsManagerSession })
      await within(primaryNav()).findByRole('link', { name: 'Orders, needs attention' })

      // The page itself may be showing its own messages; the failed refresh must not add one.
      const messages = screen.queryAllByRole('alert').length
      alerts.failNext()
      await act(() => vi.advanceTimersByTimeAsync(FIVE_MINUTES))
      await asked(alerts, 2)

      expect(within(primaryNav()).getByRole('link', { name: 'Orders, needs attention' })).toBeInTheDocument()
      expect(screen.queryAllByRole('alert')).toHaveLength(messages)
    })
  })

  describe('after a save on one of the three pages', () => {
    it('asks again after a shipment is changed', async () => {
      const alerts = serveAlerts({ shipments: 1 })
      serveShipments()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderApp('/shipments', { session: operationsManagerSession })
      await asked(alerts, 1)

      await user.click(within(await screen.findByRole('row', { name: /ORD-14-36/ })).getAllByRole('cell')[1])
      const dialog = within(await screen.findByRole('dialog', { name: 'ORD-14-36' }))
      await dialog.findByRole('region', { name: 'Route stops' })
      await user.selectOptions(dialog.getByLabelText('Status'), 'delayed')
      await user.click(dialog.getByRole('button', { name: 'Save changes' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      await asked(alerts, 2)
    })

    it('asks again after an order is changed', async () => {
      const alerts = serveAlerts({ orders: 1 })
      serveOrders()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderApp('/orders', { session: operationsManagerSession })
      await asked(alerts, 1)

      await user.click(within(await screen.findByRole('row', { name: /ORD-14/ })).getAllByRole('cell')[2])
      const dialog = within(await screen.findByRole('dialog', { name: 'ORD-14' }))
      await dialog.findByRole('region', { name: 'Items' })
      await user.type(dialog.getByLabelText('Notes'), 'Called the client.')
      await user.click(dialog.getByRole('button', { name: 'Save changes' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      await asked(alerts, 2)
    })

    it('asks again after an invoice is changed', async () => {
      const alerts = serveAlerts({ financials: 1 })
      serveFinancials()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderApp('/financials', { session: sessionWithRoles('Accounting Operations') })
      await asked(alerts, 1)

      await user.click(within(await screen.findByRole('row', { name: /LF-2026-0415/ })).getAllByRole('cell')[1])
      const dialog = within(await screen.findByRole('dialog', { name: 'Invoice LF-2026-0415' }))
      await dialog.findByRole('region', { name: 'Amounts' })
      await user.selectOptions(dialog.getByLabelText('Status'), 'blocked')
      await user.click(dialog.getByRole('button', { name: 'Save changes' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      await asked(alerts, 2)
    })

    it('does not ask again just for opening and closing a dialog without saving', async () => {
      const alerts = serveAlerts({ shipments: 1 })
      serveShipments()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderApp('/shipments', { session: operationsManagerSession })
      await asked(alerts, 1)

      await user.click(within(await screen.findByRole('row', { name: /ORD-14-36/ })).getAllByRole('cell')[1])
      const dialog = within(await screen.findByRole('dialog', { name: 'ORD-14-36' }))
      await user.click(dialog.getByRole('button', { name: 'Cancel' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(alerts.requests.count).toBe(1)
    })
  })
})
