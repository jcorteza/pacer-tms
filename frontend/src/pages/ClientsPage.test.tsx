import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { Session } from '../auth/session.ts'
import { serveClients } from '../test/api.ts'
import { sessionWithRoles, warehouseManagerSession } from '../test/fixtures.ts'
import { renderApp } from '../test/render.tsx'
import { server } from '../test/server.ts'

type User = ReturnType<typeof userEvent.setup>

const customerService = sessionWithRoles('Customer Service')
const DUPLICATE = 'A client with this name already exists'

async function open(as: Session = customerService, served: Parameters<typeof serveClients>[0] = {}) {
  const api = serveClients(served)
  const user = userEvent.setup()
  renderApp('/clients', { session: as })
  await screen.findByRole('row', { name: /Maple & Birch/ })
  return { api, user }
}

const row = (name: RegExp) => screen.getByRole('row', { name })
const dialog = () => within(screen.getByRole('dialog'))
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
const field = (label: string) => dialog().getByLabelText(new RegExp(`^${label}( \\(|$)`))
const activity = () => within(dialog().getByRole('region', { name: 'Activity' }))

async function openClient(user: User, name = 'Maple & Birch Retail') {
  await user.click(screen.getByRole('button', { name }))
  await screen.findByRole('dialog', { name })
}
async function retype(user: User, label: string, text: string) {
  await user.clear(field(label))
  if (text) await user.type(field(label), text)
}
const save = (user: User) => user.click(dialog().getByRole('button', { name: 'Save changes' }))

describe('clients page', () => {
  describe('who may open it', () => {
    it.each(['Operations Management', 'Customer Service', 'Dispatcher', 'Accounting Operations', 'Accounting Management'])(
      'given %s, offers Clients in the nav and lists them',
      async (role: string) => {
        await open(sessionWithRoles(role))

        expect(screen.getByRole('heading', { level: 1, name: 'Clients' })).toBeInTheDocument()
        expect(screen.getByRole('link', { name: 'Clients' })).toHaveAttribute('aria-current', 'page')
      },
    )

    it('given only Warehouse Management, shows the placeholder and requests nothing', async () => {
      const api = serveClients()
      renderApp('/clients', { session: warehouseManagerSession })

      expect(await screen.findByText(/nothing to see here/i)).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Clients' })).not.toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 50)) // long enough for a stray request to show up
      expect(api.log).toHaveLength(0)
    })
  })

  describe('list', () => {
    it("shows each client's name and contact person, email and phone", async () => {
      await open()

      expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
        'Client',
        'Contact person',
        'Contact email',
        'Contact phone',
      ])
      const maple = within(row(/Maple & Birch/))
      for (const text of ['Hannah Lindqvist', 'hannah@maplebirch.test', '(555) 015-2204']) {
        expect(maple.getByText(text)).toBeInTheDocument()
      }
    })

    it('given no clients, says to add one', async () => {
      serveClients({ rows: [] })
      renderApp('/clients', { session: customerService })

      expect(await screen.findByText('No clients yet. Add a client to get started.')).toBeInTheDocument()
    })

    it('given no clients and someone who may not add them, only says there are none', async () => {
      serveClients({ rows: [] })
      renderApp('/clients', { session: sessionWithRoles('Dispatcher') })

      expect(await screen.findByText('No clients yet.')).toBeInTheDocument()
    })

    it('given the server fails, says the clients could not be loaded', async () => {
      server.use(http.get('*/api/clients', () => new HttpResponse(null, { status: 500 })))
      renderApp('/clients', { session: customerService })

      expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    })
  })

  describe('opening a client', () => {
    it('opens from anywhere on the row', async () => {
      const { user } = await open()

      await user.click(within(row(/Maple & Birch/)).getByText('(555) 015-2204'))

      expect(await screen.findByRole('dialog', { name: 'Maple & Birch Retail' })).toBeInTheDocument()
    })

    it('opens from the keyboard', async () => {
      const { user } = await open()

      screen.getByRole('button', { name: 'Harbor Street Grocers' }).focus()
      await user.keyboard('{Enter}')

      expect(await screen.findByRole('dialog', { name: 'Harbor Street Grocers' })).toBeInTheDocument()
    })

    it('shows the company, both contacts and notes', async () => {
      const { user } = await open()

      await openClient(user)

      const expected = {
        'Client name': 'Maple & Birch Retail',
        Address: '2200 Fairview Parkway',
        City: 'Columbus',
        State: 'OH',
        'ZIP code': '43215',
        'Contact person': 'Hannah Lindqvist',
        'Contact email': 'hannah@maplebirch.test',
        'Contact phone': '(555) 015-2204',
        'Accounting contact': 'Ray Delgado',
        'Accounting email': 'ap@maplebirch.test',
        'Accounting phone': '(555) 015-2290',
        Notes: 'Receiving dock closes at 16:00.',
      }
      for (const [label, value] of Object.entries(expected)) expect(field(label)).toHaveValue(value)
    })

    it('shows their activity', async () => {
      const { user } = await open()

      await openClient(user)

      for (const text of ['6', '3', '$16,780.00', 'ORD-12', '15 Nov 2026']) {
        expect(await activity().findByText(text)).toBeInTheDocument()
      }
    })

    it('links the latest order to it', async () => {
      const { user } = await open()

      await openClient(user)

      expect(await activity().findByRole('link', { name: 'ORD-12' })).toHaveAttribute('href', '/orders/12')
    })

    it('given no orders, says there is no latest order', async () => {
      const { user } = await open()

      await openClient(user, 'Harbor Street Grocers')

      expect(await activity().findByText('None')).toBeInTheDocument()
      expect(activity().getByText('$0.00')).toBeInTheDocument()
    })

    it('given the activity cannot be loaded, says so and keeps the client editable', async () => {
      const { user } = await open()
      server.use(http.get('*/api/clients/:id/activity', () => new HttpResponse(null, { status: 500 })))

      await openClient(user)

      expect(await dialog().findByText(/could not load activity/i)).toBeInTheDocument()
      expect(field('Client name')).toBeEnabled()
    })
  })

  describe('editing', () => {
    it('saves only what changed and shows it in the list', async () => {
      const { api, user } = await open()
      await openClient(user)

      await retype(user, 'Contact person', 'Noor Haddad')
      await retype(user, 'City', 'Dayton')
      await save(user)

      await noDialog()
      expect(api.saves()).toMatchObject([
        {
          method: 'PATCH',
          path: '/clients/c-maple',
          body: {
            city: 'Dayton',
            shippingContact: { name: 'Noor Haddad', email: 'hannah@maplebirch.test', phone: '(555) 015-2204' },
          },
        },
      ])
      expect(Object.keys(api.saves()[0].body as object).sort()).toEqual(['city', 'shippingContact'])
      expect(await screen.findByText('Noor Haddad')).toBeInTheDocument()
    })

    it.each([
      ['Client name', '', 'Client name is required.'],
      ['City', '', 'City is required.'],
      ['ZIP code', '4321', 'Enter a 5-digit ZIP code.'],
      ['Contact email', 'nope', 'Enter a valid email address.'],
      ['Accounting phone', '', 'Accounting phone is required.'],
      ['Accounting email', '', 'Accounting email is required.'],
    ])('given %s of "%s", says what is wrong and saves nothing', async (label: string, value: string, message: string) => {
      const { api, user } = await open()
      await openClient(user)

      await retype(user, label, value)
      await save(user)

      expect(field(label)).toHaveAccessibleDescription(message)
      expect(api.saves()).toEqual([])
    })

    it('given all the accounting fields are cleared, removes the accounting contact', async () => {
      const { api, user } = await open()
      await openClient(user)

      for (const label of ['Accounting contact', 'Accounting email', 'Accounting phone']) await retype(user, label, '')
      await save(user)

      await noDialog()
      expect(api.saves()[0].body).toEqual({ billingContact: null })
    })

    it('given no accounting contact, saves other changes without asking for one', async () => {
      const { api, user } = await open()
      await openClient(user, 'Harbor Street Grocers')

      await retype(user, 'City', 'Akron')
      await save(user)

      await noDialog()
      expect(api.saves()[0].body).toEqual({ city: 'Akron' })
    })

    it('says the contact person is used when there is no accounting contact', async () => {
      const { user } = await open()

      await openClient(user)

      expect(dialog().getByText('If left blank, the contact person above is used.')).toBeInTheDocument()
    })

    it('given only an accounting name, asks for the email and phone', async () => {
      const { api, user } = await open()
      await openClient(user, 'Harbor Street Grocers')

      await user.type(field('Accounting contact'), 'Dee Park')
      await save(user)

      expect(field('Accounting email')).toHaveAccessibleDescription('Accounting email is required.')
      expect(field('Accounting phone')).toHaveAccessibleDescription('Accounting phone is required.')
      expect(api.saves()).toEqual([])
    })

    it('given a name another client has, says so by the name and keeps what was typed', async () => {
      const { api, user } = await open()
      await openClient(user)
      api.failNextSave(409, DUPLICATE)

      await retype(user, 'Client name', 'Harbor Street Grocers')
      await save(user)

      await waitFor(() => expect(field('Client name')).toHaveAccessibleDescription(DUPLICATE))
      expect(field('Client name')).toHaveValue('Harbor Street Grocers')
    })

    it('given the save fails, says so and keeps what was typed', async () => {
      const { api, user } = await open()
      await openClient(user)
      api.failNextSave(500, 'boom')

      await retype(user, 'City', 'Dayton')
      await save(user)

      expect(await dialog().findByRole('alert')).toHaveTextContent(/could not save/i)
      expect(field('City')).toHaveValue('Dayton')
    })

    it('given Cancel, saves nothing', async () => {
      const { api, user } = await open()
      await openClient(user)
      await retype(user, 'City', 'Dayton')

      await user.click(dialog().getByRole('button', { name: 'Cancel' }))

      await noDialog()
      expect(api.saves()).toEqual([])
    })
  })

  describe('adding', () => {
    const entries = {
      'Client name': 'Summit Hardware',
      Address: '9 Ridge Rd',
      City: 'Reno',
      'ZIP code': '89502',
      'Contact person': 'Noreen Castellano',
      'Contact email': 'noreen@summit.test',
      'Contact phone': '555-0142',
    }

    it('creates a client without an accounting contact, and lists them', async () => {
      const { api, user } = await open()
      await user.click(screen.getByRole('button', { name: 'Add client' }))
      await screen.findByRole('dialog', { name: 'Add client' })

      for (const [label, value] of Object.entries(entries)) await user.type(field(label), value)
      await user.selectOptions(field('State'), 'NV')
      await user.click(dialog().getByRole('button', { name: 'Add client' }))

      await noDialog()
      expect(api.saves()).toMatchObject([
        {
          method: 'POST',
          path: '/clients',
          body: {
            name: 'Summit Hardware',
            state: 'NV',
            shippingContact: { name: 'Noreen Castellano', email: 'noreen@summit.test', phone: '555-0142' },
            billingContact: null,
          },
        },
      ])
      expect(await screen.findByRole('row', { name: /Summit Hardware/ })).toBeInTheDocument()
    })

    it('shows activity for an existing client only', async () => {
      const { user } = await open()
      await openClient(user)
      expect(activity().getByText('Open orders')).toBeInTheDocument()
      await user.click(dialog().getByRole('button', { name: 'Cancel' }))

      await user.click(screen.getByRole('button', { name: 'Add client' }))

      expect(dialog().queryByRole('region', { name: 'Activity' })).not.toBeInTheDocument()
    })
  })

  describe('given Dispatcher, who may only read', () => {
    it('opens a client read-only', async () => {
      const { user } = await open(sessionWithRoles('Dispatcher'))
      expect(screen.queryByRole('button', { name: 'Add client' })).not.toBeInTheDocument()

      await openClient(user)

      for (const label of ['Client name', 'State', 'Accounting email', 'Notes']) expect(field(label)).toBeDisabled()
      expect(dialog().queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
    })
  })
})
