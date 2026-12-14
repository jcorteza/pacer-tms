import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { Session } from '../auth/session.ts'
import { serveCarriers, serveShipments } from '../test/api.ts'
import { sessionWithRoles, warehouseManagerSession } from '../test/fixtures.ts'
import { currentLocation, renderApp } from '../test/render.tsx'
import { server } from '../test/server.ts'

type User = ReturnType<typeof userEvent.setup>

const dispatcher = sessionWithRoles('Dispatcher')
const SKYBRIDGE = 'Skybridge Air Cargo'

async function open(as: Session = dispatcher) {
  const api = serveCarriers()
  const user = userEvent.setup()
  renderApp('/carriers', { session: as })
  await screen.findByRole('row', { name: /Skybridge/ })
  return { api, user }
}

const row = (name: RegExp) => within(screen.getByRole('row', { name }))
/** A row's cells after the star's: carrier, contact, modes, pricing, shipments, last shipment. */
const cells = (name: RegExp) => row(name).getAllByRole('cell').slice(1)
const starCell = (name: RegExp) => row(name).getAllByRole('cell')[0]
const dialog = () => within(screen.getByRole('dialog'))
const field = (label: string) => dialog().getByLabelText(new RegExp(`^${label}( \\(|$)`))
const chip = (group: string, name: string) => within(dialog().getByRole('group', { name: group })).getByRole('button', { name })
const press = (user: User, name: string) => user.click(dialog().getByRole('button', { name }))

async function view(user: User, name = SKYBRIDGE) {
  await user.click(screen.getByRole('button', { name }))
  await screen.findByRole('dialog', { name })
}
async function edit(user: User, name = SKYBRIDGE) {
  await view(user, name)
  await press(user, 'Edit')
}
async function retype(user: User, label: string, text: string) {
  await user.clear(field(label))
  if (text) await user.type(field(label), text)
}
const save = (user: User) => press(user, 'Save changes')
/** Saving returns to view mode. */
const saved = () => waitFor(() => expect(dialog().getByRole('button', { name: 'Edit' })).toBeInTheDocument())

describe('carriers page', () => {
  describe('who may open it', () => {
    it.each(['Operations Management', 'Dispatcher', 'Accounting Operations', 'Accounting Management'])(
      'given %s, offers Carriers in the nav and lists them',
      async (role: string) => {
        await open(sessionWithRoles(role))

        expect(screen.getByRole('heading', { level: 1, name: 'Carriers' })).toBeInTheDocument()
        expect(screen.getByRole('link', { name: 'Carriers' })).toHaveAttribute('aria-current', 'page')
      },
    )

    it('given only Warehouse Management, shows the placeholder and requests nothing', async () => {
      const api = serveCarriers()
      renderApp('/carriers', { session: warehouseManagerSession })

      expect(await screen.findByText(/nothing to see here/i)).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Carriers' })).not.toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 50)) // long enough for a stray request to show up
      expect(api.log).toHaveLength(0)
    })
  })

  describe('table', () => {
    it('lists preferred carriers first, with these columns', async () => {
      await open()

      expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
        'Preferred',
        'Carrier',
        'Contact',
        'Modes',
        'Basic pricing',
        'Shipments',
        'Last shipment',
      ])
      const names = screen.getAllByRole('row').slice(1).map((r) => within(r).getByRole('button').textContent)
      expect(names).toEqual([SKYBRIDGE, 'Prairie Rail Freight'])
    })

    it('shows each carrier with its SCAC, contact, price and shipments', async () => {
      await open()

      const [carrier, contact, , price, count, last] = cells(/Skybridge/)
      expect(carrier).toHaveTextContent('SCAC SKBR')
      for (const text of ['Elena Marchetti', 'cargo@skybridge.test', '(555) 014-5109']) expect(contact).toHaveTextContent(text)
      expect(price).toHaveTextContent(/^\$1\.85 \/ kg$/)
      expect(count).toHaveTextContent(/^3$/)
      expect(last).toHaveTextContent('ORD-12-34')
      expect(last).toHaveTextContent('4 Nov 2026')
    })

    it('links the last shipment to it, without opening the carrier', async () => {
      const { user } = await open()
      serveShipments()

      const link = within(cells(/Skybridge/)[5]).getByRole('link', { name: 'ORD-12-34' })
      expect(link).toHaveAttribute('href', '/shipments/34')
      await user.click(link)

      expect(await screen.findByRole('dialog', { name: 'ORD-12-34' })).toBeInTheDocument()
      expect(currentLocation().pathname).toBe('/shipments/34')
    })

    it('links the last shipment in the carrier’s details too', async () => {
      const { user } = await open()

      await view(user)

      expect(dialog().getByRole('link', { name: 'ORD-12-34' })).toHaveAttribute('href', '/shipments/34')
    })

    it('given no SCAC, leaves it out', async () => {
      await open()

      expect(cells(/Prairie/)[0]).toHaveTextContent(/^Prairie Rail Freight$/)
    })

    it('marks only preferred carriers with a star, in its own column', async () => {
      await open()

      expect(within(starCell(/Skybridge/)).getByRole('img', { name: 'Preferred carrier' })).toBeInTheDocument()
      expect(starCell(/Prairie/)).toBeEmptyDOMElement()
    })

    it('shows two modes and counts the rest', async () => {
      await open()

      const modes = cells(/Skybridge/)[2]
      expect(modes).toHaveTextContent('Air')
      expect(modes).toHaveTextContent('Road FTL')
      expect(modes).toHaveTextContent('+2')
      expect(modes).not.toHaveTextContent('Reefer')
      expect(cells(/Prairie/)[2]).toHaveTextContent(/^Rail intermodal$/)
    })

    it('says in words when there is no price or shipment', async () => {
      await open()

      const [, , , price, count, last] = cells(/Prairie/)
      expect(price).toHaveTextContent(/^Not set$/)
      expect(count).toHaveTextContent(/^0$/)
      expect(last).toHaveTextContent(/^None$/)
    })

    it('given no carriers, says so', async () => {
      serveCarriers({ rows: [] })
      renderApp('/carriers', { session: dispatcher })

      expect(await screen.findByText('No carriers yet.')).toBeInTheDocument()
    })

    it('given the server fails, says the carriers could not be loaded', async () => {
      server.use(http.get('*/api/carriers', () => new HttpResponse(null, { status: 500 })))
      renderApp('/carriers', { session: dispatcher })

      expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    })
  })

  describe('view mode', () => {
    it('opens from anywhere on the row, and from the keyboard', async () => {
      const { user } = await open()

      await user.click(cells(/Skybridge/)[1])
      expect(await screen.findByRole('dialog', { name: SKYBRIDGE })).toBeInTheDocument()
      await press(user, 'Close')

      screen.getByRole('button', { name: 'Prairie Rail Freight' }).focus()
      await user.keyboard('{Enter}')
      expect(await screen.findByRole('dialog', { name: 'Prairie Rail Freight' })).toBeInTheDocument()
    })

    it('shows everything about the carrier, with nothing to type in', async () => {
      const { user } = await open()

      await view(user)

      const shown = [
        'SCAC SKBR', 'USDOT 3150668', 'Elena Marchetti', 'cargo@skybridge.test', '(555) 014-5109',
        'Air', 'Road FTL', 'Road LTL', 'Reefer', 'Expedited', 'ORD to LAX', 'ORD to MIA',
        '$1.85 / kg', '$210.00', 'Book 24 hours ahead.', '12', 'ORD-12-34',
      ]
      for (const text of shown) expect(screen.getByRole('dialog')).toHaveTextContent(text)
      expect(dialog().queryByRole('textbox')).not.toBeInTheDocument()
    })

    it('shows the accounting contact, or says the contact person is used when there is none', async () => {
      const { user } = await open()

      await view(user)
      const contact = within(dialog().getByRole('region', { name: 'Accounting contact' }))
      for (const text of ['Alicia Brandt', 'ap@skybridge.test', '(555) 014-2290']) expect(contact.getByText(text)).toBeInTheDocument()
      await press(user, 'Close')

      await view(user, 'Prairie Rail Freight')
      const none = within(dialog().getByRole('region', { name: 'Accounting contact' }))
      expect(none.getByText('Not set. The contact person is used.')).toBeInTheDocument()
    })

    it('says a carrier is preferred only when it is', async () => {
      const { user } = await open()
      await view(user)
      expect(dialog().getByText('Preferred carrier')).toBeInTheDocument()
      await press(user, 'Close')

      await view(user, 'Prairie Rail Freight')

      expect(screen.getByRole('dialog')).not.toHaveTextContent(/preferred carrier/i)
    })

    it('closes on Escape', async () => {
      const { user } = await open()
      await view(user)

      await user.keyboard('{Escape}')

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it.each(['Accounting Operations', 'Accounting Management'])('given %s, offers no Edit', async (role: string) => {
      const { user } = await open(sessionWithRoles(role))

      await view(user)

      expect(dialog().queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    })
  })

  describe('editing', () => {
    it('saves only what changed, then shows it', async () => {
      const { api, user } = await open()
      await edit(user)

      await retype(user, 'Contact name', 'Noor Haddad')
      await user.click(chip('Modes', 'Reefer'))
      await user.click(chip('Service levels', 'White glove'))
      await save(user)

      await saved()
      expect(api.saves).toEqual([
        {
          path: '/carriers/2',
          body: {
            contactName: 'Noor Haddad',
            modes: ['Road FTL', 'Road LTL', 'Air'],
            serviceLevels: ['Expedited', 'White glove', 'Express'],
          },
        },
      ])
      expect(screen.getByRole('dialog')).toHaveTextContent('Noor Haddad')
    })

    it('changes the accounting contact, saving all three fields together', async () => {
      const { api, user } = await open()
      await edit(user)
      expect(field('Accounting contact name')).toHaveValue('Alicia Brandt')

      await retype(user, 'Accounting contact name', 'Ben Okafor')
      await save(user)

      await saved()
      expect(api.saves).toEqual([
        {
          path: '/carriers/2',
          body: { accountingContactName: 'Ben Okafor', accountingContactEmail: 'ap@skybridge.test', accountingContactPhone: '(555) 014-2290' },
        },
      ])
    })

    it('adds an accounting contact to a carrier without one', async () => {
      const { api, user } = await open()
      await edit(user, 'Prairie Rail Freight')

      await retype(user, 'Accounting contact name', 'Alicia Brandt')
      await retype(user, 'Accounting contact email', 'ap@prairie.test')
      await retype(user, 'Accounting contact phone', '(555) 014-3321')
      await save(user)

      await saved()
      expect(api.saves[0].body).toEqual({ accountingContactName: 'Alicia Brandt', accountingContactEmail: 'ap@prairie.test', accountingContactPhone: '(555) 014-3321' })
    })

    it('removes it by emptying all three fields', async () => {
      const { api, user } = await open()
      await edit(user)

      for (const label of ['name', 'email', 'phone']) await retype(user, `Accounting contact ${label}`, '')
      await save(user)

      await saved()
      expect(api.saves[0].body).toEqual({ accountingContactName: null, accountingContactEmail: null, accountingContactPhone: null })
    })

    it.each([
      ['only a name', { name: 'Alicia Brandt', email: '', phone: '' }],
      ['no phone', { name: 'Alicia Brandt', email: 'ap@prairie.test', phone: '' }],
      ['only a phone', { name: '', email: '', phone: '555' }],
    ])('given %s, asks for all three or none, and saves nothing', async (_case, values) => {
      const { api, user } = await open()
      await edit(user, 'Prairie Rail Freight')

      for (const [label, value] of Object.entries(values)) await retype(user, `Accounting contact ${label}`, value)
      await save(user)

      expect(field('Accounting contact name')).toHaveAccessibleDescription('Enter all three accounting contact fields, or leave them all empty.')
      expect(api.saves).toEqual([])
    })

    it('given a bad accounting contact email, says so', async () => {
      const { api, user } = await open()
      await edit(user, 'Prairie Rail Freight')

      await retype(user, 'Accounting contact name', 'Alicia Brandt')
      await retype(user, 'Accounting contact email', 'nope')
      await retype(user, 'Accounting contact phone', '555')
      await save(user)

      expect(field('Accounting contact email')).toHaveAccessibleDescription('Enter a valid email address.')
      expect(api.saves).toEqual([])
    })

    it('marks and unmarks preferred, applied on save', async () => {
      const { api, user } = await open()
      await edit(user)

      await press(user, 'Unmark as preferred')
      expect(api.saves).toEqual([])
      expect(dialog().getByRole('button', { name: 'Mark as preferred' })).toBeInTheDocument()
      await save(user)

      await saved()
      expect(api.saves[0].body).toEqual({ preferred: false })
    })

    it('adds and removes routes', async () => {
      const { api, user } = await open()
      await edit(user)

      await press(user, 'Remove route 1')
      await press(user, 'Add route')
      await user.type(field('Route 2'), 'ORD to DFW')
      await save(user)

      await saved()
      expect(api.saves[0].body).toEqual({ routes: ['ORD to MIA', 'ORD to DFW'] })
    })

    it('changes and clears pricing', async () => {
      const { api, user } = await open()
      await edit(user)

      await retype(user, 'Rate', '')
      await user.selectOptions(field('Per'), '')
      await retype(user, 'Minimum charge', '250')
      await save(user)

      await saved()
      expect(api.saves[0].body).toEqual({ rate: null, rateUnit: null, minimumCharge: '250' })
    })

    it.each([
      ['Contact name', '', 'Contact name is required.'],
      ['Email', 'nope', 'Enter a valid email address.'],
      ['Rate', 'cheap', 'Enter an amount, such as 12.50.'],
      ['Minimum charge', '-1', 'Enter an amount, such as 12.50.'],
    ])('given %s of "%s", says what is wrong and saves nothing', async (label: string, value: string, message: string) => {
      const { api, user } = await open()
      await edit(user)

      await retype(user, label, value)
      await save(user)

      expect(field(label)).toHaveAccessibleDescription(message)
      expect(api.saves).toEqual([])
    })

    it('given a rate with no unit, asks for one', async () => {
      const { api, user } = await open()
      await edit(user)

      await user.selectOptions(field('Per'), '')
      await save(user)

      expect(field('Per')).toHaveAccessibleDescription('Choose what the rate is per.')
      expect(api.saves).toEqual([])
    })

    it('given the save fails, says so and keeps what was typed', async () => {
      const { api, user } = await open()
      await edit(user)
      api.failNextSave(500, 'boom')

      await retype(user, 'Contact name', 'Noor Haddad')
      await save(user)

      expect(await dialog().findByRole('alert')).toHaveTextContent(/could not save/i)
      expect(field('Contact name')).toHaveValue('Noor Haddad')
    })

    it.each([
      ['Cancel', (user: User) => press(user, 'Cancel')],
      ['Escape', (user: User) => user.keyboard('{Escape}')],
    ])('given %s, returns to view mode unchanged', async (_way: string, leave: (user: User) => Promise<void>) => {
      const { api, user } = await open()
      await edit(user)
      await retype(user, 'Contact name', 'Noor Haddad')

      await leave(user)

      expect(screen.getByRole('dialog')).toHaveTextContent('Elena Marchetti')
      expect(dialog().getByRole('button', { name: 'Edit' })).toBeInTheDocument()
      expect(api.saves).toEqual([])
    })
  })
})
