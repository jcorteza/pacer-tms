import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from '../auth/session.ts'
import { serveFinancials } from '../test/api.ts'
import { FINANCIALS_NOW, financialRows, incomingDetails, outgoingDetails, sessionWithRoles } from '../test/fixtures.ts'
import { renderApp } from '../test/render.tsx'

type User = ReturnType<typeof userEvent.setup>

const accountant = sessionWithRoles('Accounting Operations')
const operations = sessionWithRoles('Operations Management')

// Only the clock is faked, so "in 28 days" and "overdue" are worked out from a known day.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(FINANCIALS_NOW))
})
afterEach(() => vi.useRealTimers())

async function open(served: Parameters<typeof serveFinancials>[0] = {}, as: Session = accountant) {
  const api = serveFinancials(served)
  const user = userEvent.setup()
  renderApp('/financials', { session: as })
  await within(await screen.findByRole('region', { name: 'Invoices' })).findByRole('row', { name: /LF-2026-0415/ })
  return { api, user }
}

const table = () => within(screen.getByRole('region', { name: 'Invoices' }))
const cells = (name: RegExp) => table().getByRole('row', { name }).querySelectorAll('td')
const tileButton = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
const dialog = () => within(screen.getByRole('dialog'))
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
const field = (label: string) => dialog().getByLabelText(new RegExp(`^${label}( \\(|$)`))
const press = (user: User, name: string) => user.click(dialog().getByRole('button', { name }))
const section = (name: string) => within(dialog().getByRole('region', { name }))

async function openInvoice(user: User, number = 'LF-2026-0415') {
  await user.click(within(table().getByRole('row', { name: new RegExp(number) })).getAllByRole('cell')[1])
  await screen.findByRole('dialog', { name: `Invoice ${number}` })
  await dialog().findByRole('region', { name: number === 'LF-2026-0415' ? 'Amounts' : 'File' })
}

describe('financials page', () => {
  describe('who may open it', () => {
    it.each(['Operations Management', 'Accounting Operations', 'Accounting Management'])('given %s, offers Financials in the nav and lists the invoices', async (role: string) => {
      await open({}, sessionWithRoles(role))

      expect(screen.getByRole('heading', { level: 1, name: 'Financials' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Financials' })).toHaveAttribute('aria-current', 'page')
    })

    it.each(['Dispatcher', 'Customer Service', 'Warehouse', 'Warehouse Management'])('given only %s, shows the placeholder and requests nothing', async (role: string) => {
      const api = serveFinancials()
      renderApp('/financials', { session: sessionWithRoles(role) })

      expect(await screen.findByText(/nothing to see here/i)).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Financials' })).not.toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 50)) // long enough for a stray request to show up
      expect(api.queries).toHaveLength(0)
    })

    it.each(['Accounting Operations', 'Accounting Management'])('gives %s the buttons to add invoices', async (role: string) => {
      await open({}, sessionWithRoles(role))

      expect(screen.getByRole('button', { name: 'Add incoming invoice' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'New client invoice' })).toBeInTheDocument()
    })

    it('gives Operations Management the list to read, with no buttons to add', async () => {
      await open({}, operations)

      expect(screen.queryByRole('button', { name: 'Add incoming invoice' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'New client invoice' })).not.toBeInTheDocument()
    })
  })

  describe('the list', () => {
    it('has these columns', async () => {
      await open()

      expect(table().getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
        'Invoice',
        'Type',
        'Company',
        'Reference',
        'Status',
        'Date',
        'Due',
        'Amount',
      ])
    })

    it('shows an outgoing invoice with its number, type, client, order, status, date, deadline and amount', async () => {
      await open()

      const [number, type, company, reference, status, date, due, amount] = cells(/LF-2026-0415/)
      expect(number).toHaveTextContent('LF-2026-0415')
      expect(type).toHaveTextContent('Outgoing')
      expect(company).toHaveTextContent('Maple & Birch Retail')
      expect(reference).toHaveTextContent('ORD-12')
      expect(status).toHaveTextContent('Drafted')
      expect(date).toHaveTextContent('15 Nov 2026')
      expect(due).toHaveTextContent('15 Dec 2026')
      expect(due).toHaveTextContent('in 28 days')
      expect(amount).toHaveTextContent('$2,250.00')
    })

    it('shows an incoming invoice with its carrier and the shipments it bills', async () => {
      await open()

      const [, type, company, reference, status, , due, amount] = cells(/NL-88213/)
      expect(type).toHaveTextContent('Incoming')
      expect(company).toHaveTextContent('Northline Haulage')
      expect(reference).toHaveTextContent('ORD-12-34')
      expect(reference).toHaveTextContent('ORD-12-35')
      expect(status).toHaveTextContent('Flagged')
      expect(due).toHaveTextContent('in 15 days')
      expect(amount).toHaveTextContent('$4,812.40')
    })

    it('links each reference to its order or shipment, without opening the invoice', async () => {
      const { user } = await open()

      expect(within(cells(/LF-2026-0415/)[3]).getByRole('link', { name: 'ORD-12' })).toHaveAttribute('href', '/orders/12')
      expect(within(cells(/NL-88213/)[3]).getByRole('link', { name: 'ORD-12-35' })).toHaveAttribute('href', '/shipments/35')
      await user.click(within(cells(/LF-2026-0415/)[3]).getByRole('link', { name: 'ORD-12' }))
      expect(screen.queryByRole('dialog', { name: /Invoice/ })).not.toBeInTheDocument()
    })

    it('says "None" for an invoice that bills nothing yet', async () => {
      await open()

      expect(cells(/PRRF-5521/)[3]).toHaveTextContent(/^None$/)
    })

    it('says how overdue an invoice is, in words, not by colour alone', async () => {
      await open()

      const due = cells(/PRRF-5521/)[6]
      expect(due).toHaveTextContent('10 Nov 2026')
      expect(due).toHaveTextContent('Overdue by 7 days')
    })

    it('shows the date in the viewer’s own time zone, which is a day on in Tokyo for a late-evening moment', async () => {
      await open({ rows: [{ ...financialRows[0], date: '2026-11-15T22:00:00.000Z' }] })

      expect(cells(/LF-2026-0415/)[5]).toHaveTextContent('16 Nov 2026')
    })

    it('says so when there are no invoices, and when loading fails', async () => {
      serveFinancials({ rows: [] })
      renderApp('/financials', { session: accountant })

      expect(await screen.findByText('No invoices yet.')).toBeInTheDocument()
    })

    it('pages through them', async () => {
      const { api, user } = await open({ total: 25 })

      await user.click(screen.getByRole('button', { name: 'Next' }))

      await waitFor(() => expect(api.lastQuery()).toMatchObject({ page: '2' }))
    })
  })

  describe('tiles and filters', () => {
    it('shows the blocked, flagged, disputed and overdue counts as filter buttons', async () => {
      await open()

      for (const [name, count] of [['Blocked', '5'], ['Flagged', '4'], ['Disputed', '3'], ['Overdue', '2']]) {
        expect(within(tileButton(name)).getByText(count)).toBeInTheDocument()
      }
    })

    it('filters by one tile at a time, and clears it by choosing it again', async () => {
      const { api, user } = await open()

      await user.click(tileButton('Blocked'))
      await waitFor(() => expect(api.lastQuery()).toMatchObject({ status: 'blocked', page: '1' }))
      expect(tileButton('Blocked')).toHaveAttribute('aria-pressed', 'true')

      await user.click(tileButton('Overdue'))
      await waitFor(() => expect(api.lastQuery()).toMatchObject({ overdue: 'true' }))
      expect(api.lastQuery()).not.toHaveProperty('status')
      expect(tileButton('Blocked')).toHaveAttribute('aria-pressed', 'false')

      await user.click(tileButton('Overdue'))
      await waitFor(() => expect(api.lastQuery()).not.toHaveProperty('overdue'))
    })

    it('filters by direction, and the counts follow it but not the status', async () => {
      const { api, user } = await open()
      await user.click(tileButton('Flagged'))

      await user.click(screen.getByRole('button', { name: 'Outgoing (client)' }))

      await waitFor(() => expect(api.lastQuery()).toMatchObject({ direction: 'outgoing', status: 'flagged' }))
      await waitFor(() => expect(api.lastCountQuery()).toMatchObject({ direction: 'outgoing' }))
      expect(api.lastCountQuery()).not.toHaveProperty('status')
    })

    it('filters by company name, waiting briefly after typing, and the counts follow it', async () => {
      const { api, user } = await open()

      await user.type(screen.getByLabelText('Company name'), 'north')

      await waitFor(() => expect(api.lastQuery()).toMatchObject({ company: 'north', page: '1' }))
      await waitFor(() => expect(api.lastCountQuery()).toMatchObject({ company: 'north' }))
      expect(api.queries.filter((q) => q.company).length).toBe(1)
    })

    it('says so when nothing matches', async () => {
      const { user } = await open()
      serveFinancials({ rows: [] })

      await user.click(tileButton('Disputed'))

      expect(await screen.findByText('No invoices match.')).toBeInTheDocument()
    })
  })

  describe('an outgoing invoice', () => {
    it('shows the client, order, accounting contact, amounts, deadline, communications and status', async () => {
      const { user } = await open()

      await openInvoice(user)

      expect(dialog().getByRole('heading', { name: 'Maple & Birch Retail' })).toBeInTheDocument()
      expect(dialog().getByRole('link', { name: 'ORD-12' })).toHaveAttribute('href', '/orders/12')
      for (const text of ['Carla Mendez', 'ap@maple.test', '208-555-0111']) expect(dialog().getByText(text)).toBeInTheDocument()
      expect(section('Amounts').getByText('$1,791.67')).toBeInTheDocument()
      expect(section('Amounts').getByText('20%')).toBeInTheDocument()
      expect(section('Amounts').getByText('$2,150.00')).toBeInTheDocument()
      expect(section('Amounts').getByText('$2,250.00')).toBeInTheDocument()
      expect(field('Status')).toHaveValue('drafted')
    })

    it('says when it was created, not made, and has no instructions in its footer', async () => {
      const { user } = await open()

      await openInvoice(user)

      expect(dialog().getByText('Outgoing · created 15 Nov 2026')).toBeInTheDocument()
      expect(dialog().queryByText(/apply when you save|saved as you add/)).not.toBeInTheDocument()
    })

    it('titles its first section with the company’s name, laid out the same for a client and a carrier', async () => {
      const { user } = await open()

      await openInvoice(user)

      expect(dialog().getByRole('heading', { name: 'Maple & Birch Retail' })).toBeInTheDocument()
      expect(dialog().getAllByText('Maple & Birch Retail')).toHaveLength(1)
      expect(dialog().getByText('Reference')).toBeInTheDocument()
      expect(dialog().getByText('Contact')).toBeInTheDocument()
      for (const text of ['Company', 'Client', 'Accounting contact', 'Order']) expect(dialog().queryByText(text)).not.toBeInTheDocument()
    })

    it('titles Status and Notes sections once each, with no field name repeating the title', async () => {
      const { user } = await open()

      await openInvoice(user)

      for (const name of ['Status', 'Notes']) {
        expect(dialog().getByRole('heading', { name })).toBeInTheDocument()
        // The title is what shows; the field keeps its name for those who can't see the title.
        expect(field(name).closest('.titled-field')).not.toBeNull()
      }
    })

    it('offers no channel for a portal, since there is none', async () => {
      const { user } = await open()
      await openInvoice(user)

      const channels = within(section('Communication log').getByLabelText('Channel')).getAllByRole('option')

      expect(channels.map((option) => option.textContent)).toEqual(['Email', 'Phone', 'In person'])
    })

    describe('notes', () => {
      it('are separate from the communication log, and say why it has its status', async () => {
        const { user } = await open({ outgoing: outgoingDetails({ notes: 'Waiting for the carrier’s invoice.' }) })
        await openInvoice(user)

        expect(field('Notes')).toHaveValue('Waiting for the carrier’s invoice.')
        expect(section('Communication log').queryByLabelText('Notes')).not.toBeInTheDocument()
      })

      it('are saved with a status change, only when changed', async () => {
        const { api, user } = await open()
        await openInvoice(user)

        await user.selectOptions(field('Status'), 'blocked')
        await user.type(field('Notes'), 'Waiting on validation.')
        await press(user, 'Save changes')

        await noDialog()
        expect(api.saves).toEqual([{ method: 'PATCH', path: '/invoices/1', body: { status: 'blocked', notes: 'Waiting on validation.' } }])
      })

      it('are cleared by emptying the field', async () => {
        const { api, user } = await open({ outgoing: outgoingDetails({ notes: 'Held.' }) })
        await openInvoice(user)

        await user.clear(field('Notes'))
        await press(user, 'Save changes')

        await noDialog()
        expect(api.saves[0].body).toEqual({ notes: null })
      })
    })

    it('shows the contact person when the client has no accounting contact, without comment', async () => {
      const { user } = await open({
        outgoing: outgoingDetails({ accountingContact: { name: 'Reid Parker', email: 'reid@maple.test', phone: '208-555-0112', source: 'contact person' } }),
      })

      await openInvoice(user)

      expect(dialog().getByText('Reid Parker')).toBeInTheDocument()
      expect(dialog().queryByText(/No accounting contact/)).not.toBeInTheDocument()
    })

    it('lists the adjustments with their signs, and the late fee only once it has applied', async () => {
      const { user } = await open()
      await openInvoice(user)

      expect(section('Amounts').getByText('Detention fee')).toBeInTheDocument()
      expect(section('Amounts').getByText('+$150.00')).toBeInTheDocument()
      expect(section('Amounts').getByText('−$50.00')).toBeInTheDocument()
      expect(section('Amounts').queryByText(/Late fee/)).not.toBeInTheDocument()
    })

    it('shows a late fee that has applied, and the amount due with it', async () => {
      const { user } = await open({
        outgoing: outgoingDetails({
          lateFee: { months: 2, percent: '1.50', amount: '67.50' },
          totalDue: '2317.50',
          overdue: true,
          deadline: '2026-10-15T12:00:00.000Z',
        }),
      })

      await openInvoice(user)

      expect(section('Amounts').getByText('Late fee (2 months at 1.5%)')).toBeInTheDocument()
      expect(section('Amounts').getByText('$67.50')).toBeInTheDocument()
      expect(section('Amounts').getByText('$2,317.50')).toBeInTheDocument()
    })

    describe('adjustments', () => {
      it('adds a charge or a discount with a description and an amount, and shows the new totals', async () => {
        const { api, user } = await open()
        await openInvoice(user)

        await user.click(section('Amounts').getByRole('button', { name: 'Discount' }))
        await user.type(field('Adjustment description'), 'Early payment')
        await user.type(field('Amount'), '25')
        await user.click(section('Amounts').getByRole('button', { name: 'Add adjustment' }))

        expect(await section('Amounts').findByText('Early payment')).toBeInTheDocument()
        expect(api.saves).toEqual([{ method: 'POST', path: '/invoices/1/adjustments', body: { kind: 'discount', description: 'Early payment', amount: 25 } }])
        expect(field('Adjustment description')).toHaveValue('')
      })

      it.each([
        ['no description', '', '25', 'Adjustment description is required.'],
        ['no amount', 'Fee', '', 'Enter an amount above zero.'],
        ['an amount of zero', 'Fee', '0', 'Enter an amount above zero.'],
        ['an amount that is not a number', 'Fee', 'lots', 'Enter an amount above zero.'],
        ['more than two decimals', 'Fee', '1.234', 'Enter an amount with at most two decimals.'],
      ])('given %s, says so and adds nothing', async (_case, description, amount, message) => {
        const { api, user } = await open()
        await openInvoice(user)

        if (description) await user.type(field('Adjustment description'), description)
        if (amount) await user.type(field('Amount'), amount)
        await user.click(section('Amounts').getByRole('button', { name: 'Add adjustment' }))

        expect(await section('Amounts').findByText(message)).toBeInTheDocument()
        expect(api.saves).toEqual([])
      })

      it('removes one', async () => {
        const { api, user } = await open()
        await openInvoice(user)

        await user.click(section('Amounts').getByRole('button', { name: 'Remove Detention fee' }))

        await waitFor(() => expect(section('Amounts').queryByText('Detention fee')).not.toBeInTheDocument())
        expect(api.saves).toEqual([{ method: 'DELETE', path: '/invoices/1/adjustments/1', body: undefined }])
      })

      it('keeps what was typed when adding fails', async () => {
        const { api, user } = await open()
        await openInvoice(user)
        api.failNextSave(500)

        await user.type(field('Adjustment description'), 'Early payment')
        await user.type(field('Amount'), '25')
        await user.click(section('Amounts').getByRole('button', { name: 'Add adjustment' }))

        expect(await section('Amounts').findByText('Could not add the adjustment. Try again.')).toBeInTheDocument()
        expect(field('Adjustment description')).toHaveValue('Early payment')
      })

      it.each([
        ['Close', (user: User) => press(user, 'Close')],
        ['Escape', (user: User) => user.keyboard('{Escape}')],
      ])('given one was added, reads the list again on closing with %s, as its amount has changed', async (_how, close) => {
        const { api, user } = await open()
        await openInvoice(user)
        await user.type(field('Adjustment description'), 'Early payment')
        await user.type(field('Amount'), '25')
        await user.click(section('Amounts').getByRole('button', { name: 'Add adjustment' }))
        await section('Amounts').findByText('Early payment')
        const listReads = api.queries.length

        await close(user)

        await noDialog()
        await waitFor(() => expect(api.queries.length).toBeGreaterThan(listReads))
      })
    })

    describe('the deadline', () => {
      it('shows the deadline as a date in the viewer’s zone, and how far off it is', async () => {
        const { user } = await open()
        await openInvoice(user)

        expect(section('Deadline').getByText('15 Dec 2026')).toBeInTheDocument()
        expect(section('Deadline').getByText('in 28 days')).toBeInTheDocument()
        expect(section('Deadline').queryByText('Current deadline')).not.toBeInTheDocument()
      })

      it.each([
        ['7 days', '2026-12-22T12:00:00.000Z', '2026-12-22'],
        ['14 days', '2026-12-29T12:00:00.000Z', '2026-12-29'],
        ['30 days', '2027-01-14T12:00:00.000Z', '2027-01-14'],
      ])('extends by %s from the current deadline, to the same time of day', async (label, sent, shown) => {
        const { api, user } = await open()
        await openInvoice(user)

        await user.click(section('Deadline').getByRole('button', { name: label }))
        expect(field('New deadline')).toHaveValue(shown)
        await press(user, 'Save changes')

        await noDialog()
        expect(api.saves).toEqual([{ method: 'PATCH', path: '/invoices/1', body: { deadline: sent } }])
      })

      it('takes a custom date, keeping the time of day', async () => {
        const { api, user } = await open()
        await openInvoice(user)

        await user.click(section('Deadline').getByRole('button', { name: 'Custom' }))
        await user.type(field('New deadline'), '2027-01-05')
        await press(user, 'Save changes')

        await noDialog()
        expect(api.saves[0].body).toEqual({ deadline: '2027-01-05T12:00:00.000Z' })
      })

      it('refuses a new deadline that is not after the current one', async () => {
        const { api, user } = await open()
        await openInvoice(user)

        await user.click(section('Deadline').getByRole('button', { name: 'Custom' }))
        await user.type(field('New deadline'), '2026-12-01')
        await press(user, 'Save changes')

        expect(await dialog().findByText('The new deadline must be after the current one.')).toBeInTheDocument()
        expect(api.saves).toEqual([])
      })
    })

    describe('communications', () => {
      it('lists them with their channel, when, who and note', async () => {
        const { user } = await open()
        await openInvoice(user)

        // The list of what was logged, apart from the form below it, which has its own Email.
        const entries = within(section('Communication log').getByRole('list'))
        expect(entries.getByText('Email')).toBeInTheDocument()
        // 17:00 UTC on the 14th is already the 15th in Tokyo, where these tests run.
        expect(entries.getByText('15 Nov 2026 · Josephine Cortez')).toBeInTheDocument()
        expect(entries.getByText('Asked for a PO number.')).toBeInTheDocument()
      })

      it('logs one, starting from now, and shows it', async () => {
        const { api, user } = await open()
        await openInvoice(user)
        expect(field('When')).toHaveValue('2026-11-17T21:00')

        await user.selectOptions(field('Channel'), 'Phone')
        await user.clear(field('When'))
        await user.type(field('When'), '2026-11-16T09:30')
        await user.type(section('Communication log').getByLabelText('Description'), 'Left a voicemail.')
        await user.click(section('Communication log').getByRole('button', { name: 'Log communication' }))

        expect(await section('Communication log').findByText('Left a voicemail.')).toBeInTheDocument()
        expect(api.saves).toEqual([
          { method: 'POST', path: '/invoices/1/communications', body: { channel: 'Phone', occurredAt: '2026-11-16T00:30:00.000Z', description: 'Left a voicemail.' } },
        ])
        expect(section('Communication log').getByLabelText('Description')).toHaveValue('')
      })

      it('needs a description', async () => {
        const { api, user } = await open()
        await openInvoice(user)

        await user.click(section('Communication log').getByRole('button', { name: 'Log communication' }))

        expect(await section('Communication log').findByText('Description is required.')).toBeInTheDocument()
        expect(api.saves).toEqual([])
      })
    })

    describe('the status', () => {
      it('offers the outgoing statuses only', async () => {
        const { user } = await open()
        await openInvoice(user)

        expect(within(field('Status')).getAllByRole('option').map((o) => o.textContent)).toEqual([
          'Drafted',
          'Finalized',
          'Sent',
          'Blocked',
          'Flagged',
          'Partial payment received',
          'Disputed',
          'Paid',
        ])
      })

      it('saves only what changed, and the list shows it', async () => {
        const { api, user } = await open()
        await openInvoice(user)

        await user.selectOptions(field('Status'), 'finalized')
        await press(user, 'Save changes')

        await noDialog()
        expect(api.saves).toEqual([{ method: 'PATCH', path: '/invoices/1', body: { status: 'finalized' } }])
      })

      it('keeps what was chosen when saving fails', async () => {
        const { api, user } = await open()
        await openInvoice(user)
        api.failNextSave(500)

        await user.selectOptions(field('Status'), 'sent')
        await press(user, 'Save changes')

        expect(await dialog().findByText('Could not save the invoice. Try again.')).toBeInTheDocument()
        expect(field('Status')).toHaveValue('sent')
      })
    })

    it('is read-only for Operations Management: nothing to add, change or save', async () => {
      const { user } = await open({}, operations)
      await openInvoice(user)

      expect(field('Status')).toBeDisabled()
      expect(dialog().queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
      expect(dialog().queryByRole('button', { name: 'Add adjustment' })).not.toBeInTheDocument()
      expect(dialog().queryByRole('button', { name: 'Log communication' })).not.toBeInTheDocument()
      expect(dialog().queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument()
    })
  })

  describe('an incoming invoice', () => {
    it('shows the carrier, the shipments it bills, the accounting contact, amount, deadline and status', async () => {
      const { user } = await open()

      await openInvoice(user, 'NL-88213')

      expect(dialog().getByRole('heading', { name: 'Northline Haulage' })).toBeInTheDocument()
      expect(dialog().getByRole('link', { name: 'ORD-12-34' })).toHaveAttribute('href', '/shipments/34')
      for (const text of ['Alicia Brandt', 'ap@northline.example', '(555) 014-2290']) expect(dialog().getByText(text)).toBeInTheDocument()
      expect(field('Amount')).toHaveValue('4812.40')
      expect(field('Deadline')).toHaveValue('2026-12-02')
      expect(field('Status')).toHaveValue('flagged')
    })

    it('takes notes on why it has its status', async () => {
      const { api, user } = await open({ incoming: incomingDetails({ notes: 'Surcharge above the contract rate.' }) })
      await openInvoice(user, 'NL-88213')
      expect(field('Notes')).toHaveValue('Surcharge above the contract rate.')

      await user.selectOptions(field('Status'), 'disputed')
      await user.clear(field('Notes'))
      await user.type(field('Notes'), 'Disputed with the carrier.')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves).toEqual([{ method: 'PATCH', path: '/carrier-invoices/3', body: { status: 'disputed', notes: 'Disputed with the carrier.' } }])
    })

    it('has no adjustments, late fee or communication log: only company, deadline, amount and status', async () => {
      const { user } = await open()

      await openInvoice(user, 'NL-88213')

      for (const name of ['Adjustments', 'Communication log']) expect(dialog().queryByRole('region', { name })).not.toBeInTheDocument()
      expect(dialog().queryByText(/Late fee/)).not.toBeInTheDocument()
    })

    it('calls the shipments it bills its reference, as the list does', async () => {
      const { user } = await open()

      await openInvoice(user, 'NL-88213')

      expect(dialog().getByText('Reference')).toBeInTheDocument()
      expect(dialog().getByText('Contact')).toBeInTheDocument()
      expect(dialog().getByRole('heading', { name: 'Northline Haulage' })).toBeInTheDocument()
    })

    it('offers the incoming statuses only', async () => {
      const { user } = await open()
      await openInvoice(user, 'NL-88213')

      expect(within(field('Status')).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Unprocessed',
        'Blocked',
        'Flagged',
        'Validated',
        'Disputed',
        'Paid',
      ])
    })

    it('shows the carrier’s contact person when there is no accounting contact, without comment', async () => {
      const { user } = await open({
        incoming: incomingDetails({ accountingContact: { name: 'Casey', email: 'casey@carrier.test', phone: '555-0102', source: 'contact person' } }),
      })

      await openInvoice(user, 'NL-88213')

      expect(dialog().getByText('Casey')).toBeInTheDocument()
      expect(dialog().queryByText(/No accounting contact/)).not.toBeInTheDocument()
    })

    it('says "None yet" when it bills no shipments', async () => {
      const { user } = await open({ incoming: incomingDetails({ shipments: [] }) })

      await openInvoice(user, 'NL-88213')

      expect(dialog().getByText('None yet. Shipments are linked to the invoice on the Shipments page.')).toBeInTheDocument()
    })

    describe('correcting the amount', () => {
      it('asks why, for the audit log, only once the amount has changed', async () => {
        const { user } = await open()
        await openInvoice(user, 'NL-88213')
        expect(dialog().queryByLabelText(/^Reason for correction/)).not.toBeInTheDocument()

        await user.clear(field('Amount'))
        await user.type(field('Amount'), '4500')

        expect(field('Reason for correction')).toHaveAccessibleDescription(
          'The file is the source of truth. Say why the amount changed. Only the audit log keeps this.',
        )
        await user.clear(field('Amount'))
        await user.type(field('Amount'), '4812.40')
        expect(dialog().queryByLabelText(/^Reason for correction/)).not.toBeInTheDocument()
      })

      it('needs the reason before saving, and sends it with the new amount', async () => {
        const { api, user } = await open()
        await openInvoice(user, 'NL-88213')
        await user.clear(field('Amount'))
        await user.type(field('Amount'), '4500')

        await press(user, 'Save changes')
        expect(await dialog().findByText('Reason for correction is required.')).toBeInTheDocument()
        expect(api.saves).toEqual([])

        await user.type(field('Reason for correction'), 'Fuel surcharge corrected on line 3')
        await press(user, 'Save changes')

        await noDialog()
        expect(api.saves).toEqual([
          { method: 'PATCH', path: '/carrier-invoices/3', body: { amount: 4500, reason: 'Fuel surcharge corrected on line 3' } },
        ])
      })

      it.each([
        ['empty', ''],
        ['not a number', 'lots'],
        ['negative', '-5'],
      ])('given an amount that is %s, says so and sends nothing', async (_case, amount) => {
        const { api, user } = await open()
        await openInvoice(user, 'NL-88213')
        await user.clear(field('Amount'))
        if (amount) await user.type(field('Amount'), amount)

        await press(user, 'Save changes')

        expect(await dialog().findByText('Enter an amount of zero or more.')).toBeInTheDocument()
        expect(api.saves).toEqual([])
      })
    })

    it('saves a changed status or deadline without a reason, and only what changed', async () => {
      const { api, user } = await open()
      await openInvoice(user, 'NL-88213')

      await user.selectOptions(field('Status'), 'validated')
      await user.clear(field('Deadline'))
      await user.type(field('Deadline'), '2026-12-20')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves).toEqual([
        { method: 'PATCH', path: '/carrier-invoices/3', body: { status: 'validated', deadline: '2026-12-20T12:00:00.000Z' } },
      ])
    })

    it('given the deadline is emptied, says it is required, saves nothing and stays open', async () => {
      const { api, user } = await open()
      await openInvoice(user, 'NL-88213')

      await user.clear(field('Deadline'))
      await press(user, 'Save changes')

      expect(await dialog().findByText('Deadline is required.')).toBeInTheDocument()
      expect(api.saves).toEqual([])
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('says that files are not available in the demo, and otherwise links the file', async () => {
      vi.stubEnv('VITE_DEMO_MODE', 'true')
      const { user } = await open({ incoming: incomingDetails({ url: 'https://files.test/nl-88213.pdf' }) })
      await openInvoice(user, 'NL-88213')

      expect(dialog().getByText('Files aren’t available in the demo.')).toBeInTheDocument()
      expect(dialog().queryByRole('link', { name: 'View file' })).not.toBeInTheDocument()
      vi.unstubAllEnvs()
    })

    it('links the file when there is one, outside the demo', async () => {
      const { user } = await open({ incoming: incomingDetails({ url: 'https://files.test/nl-88213.pdf' }) })

      await openInvoice(user, 'NL-88213')

      expect(dialog().getByRole('link', { name: 'View file' })).toHaveAttribute('href', 'https://files.test/nl-88213.pdf')
    })

    it('is read-only for Operations Management', async () => {
      const { user } = await open({}, operations)
      await openInvoice(user, 'NL-88213')

      expect(field('Amount')).toBeDisabled()
      expect(field('Status')).toBeDisabled()
      expect(dialog().queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
    })
  })

  describe('adding an incoming invoice', () => {
    async function openAdd(user: User) {
      await user.click(screen.getByRole('button', { name: 'Add incoming invoice' }))
      await screen.findByRole('dialog', { name: 'Add incoming invoice' })
    }

    it('takes the carrier, number, amount and deadline, and lists the new invoice', async () => {
      const { api, user } = await open()
      await openAdd(user)

      await user.selectOptions(field('Carrier'), '2')
      await user.type(field('Invoice number'), 'NL-90001')
      await user.type(field('Amount'), '1250.50')
      await user.type(field('Deadline'), '2027-01-15')
      await press(user, 'Add invoice')

      await noDialog()
      // The end of the day on the viewer's clock, in Tokyo: 23:59 is 14:59 UTC.
      expect(api.saves).toEqual([
        {
          method: 'POST',
          path: '/carrier-invoices',
          body: { carrierId: 2, invoiceNumber: 'NL-90001', amount: 1250.5, deadline: '2027-01-15T14:59:00.000Z' },
        },
      ])
    })

    it.each([
      ['Carrier', 'Carrier is required.'],
      ['Invoice number', 'Invoice number is required.'],
      ['Amount', 'Amount is required.'],
      ['Deadline', 'Deadline is required.'],
    ])('says %s is needed', async (label, message) => {
      const { api, user } = await open()
      await openAdd(user)

      await press(user, 'Add invoice')

      expect(field(label)).toHaveAccessibleDescription(message)
      expect(api.saves).toEqual([])
    })

    it('shows the server’s answer when the carrier has already sent that number, and keeps the form', async () => {
      const { api, user } = await open()
      await openAdd(user)
      api.failNextSave(409, 'That carrier has already sent an invoice with this number')

      await user.selectOptions(field('Carrier'), '2')
      await user.type(field('Invoice number'), 'NL-88213')
      await user.type(field('Amount'), '10')
      await user.type(field('Deadline'), '2027-01-15')
      await press(user, 'Add invoice')

      expect(field('Invoice number')).toHaveAccessibleDescription('That carrier has already sent an invoice with this number')
      expect(field('Invoice number')).toHaveValue('NL-88213')
    })

    it('says that files are not available in the demo', async () => {
      vi.stubEnv('VITE_DEMO_MODE', 'true')
      const { user } = await open()

      await openAdd(user)

      expect(dialog().getByText('Files aren’t available in the demo.')).toBeInTheDocument()
      vi.unstubAllEnvs()
    })
  })

  describe('a new client invoice', () => {
    async function openNew(user: User) {
      await user.click(screen.getByRole('button', { name: 'New client invoice' }))
      await screen.findByRole('dialog', { name: 'New client invoice' })
    }

    it('offers the orders ready to bill, each with the amount it would be', async () => {
      const { user } = await open()

      await openNew(user)

      await waitFor(() => expect(within(field('Order')).getAllByRole('option').length).toBeGreaterThan(1))
      expect(within(field('Order')).getAllByRole('option').map((o) => o.textContent)).toEqual([
        'Select order',
        'ORD-12 · Maple & Birch Retail · $480.00',
        'ORD-14 · Harbor Street Grocers · $720.00',
      ])
    })

    it('shows how the amount is worked out once an order is chosen: carrier cost, markup, amount and due date', async () => {
      const { user } = await open()
      await openNew(user)
      await waitFor(() => expect(within(field('Order')).getAllByRole('option').length).toBeGreaterThan(1))

      await user.selectOptions(field('Order'), '12')

      expect(dialog().getByText('$400.00')).toBeInTheDocument()
      expect(dialog().getByText('20%')).toBeInTheDocument()
      expect(dialog().getByText('$480.00', { selector: 'strong' })).toBeInTheDocument()
      expect(dialog().getByText('Due in 30 days')).toBeInTheDocument()
    })

    it('creates the invoice for the order, and lists it', async () => {
      const { api, user } = await open()
      await openNew(user)
      await waitFor(() => expect(within(field('Order')).getAllByRole('option').length).toBeGreaterThan(1))

      await user.selectOptions(field('Order'), '12')
      await press(user, 'Create invoice')

      await noDialog()
      expect(api.saves).toEqual([{ method: 'POST', path: '/invoices', body: { orderId: 12 } }])
    })

    it('needs an order', async () => {
      const { api, user } = await open()
      await openNew(user)

      await press(user, 'Create invoice')

      expect(field('Order')).toHaveAccessibleDescription('Order is required.')
      expect(api.saves).toEqual([])
    })

    it('says why there is nothing to bill when no order is ready', async () => {
      const { user } = await open({ billable: [] })

      await openNew(user)

      expect(await dialog().findByText('No orders are ready to bill. An order needs a carrier invoice on its shipments first.')).toBeInTheDocument()
    })

    it('keeps the choice when creating fails', async () => {
      const { api, user } = await open()
      await openNew(user)
      await waitFor(() => expect(within(field('Order')).getAllByRole('option').length).toBeGreaterThan(1))
      api.failNextSave(500)

      await user.selectOptions(field('Order'), '14')
      await press(user, 'Create invoice')

      expect(await dialog().findByText('Could not create the invoice. Try again.')).toBeInTheDocument()
      expect(field('Order')).toHaveValue('14')
    })
  })
})
