import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { Session } from '../auth/session.ts'
import { serveDocuments } from '../test/api.ts'
import { sessionWithRoles } from '../test/fixtures.ts'
import { renderApp } from '../test/render.tsx'
import { server } from '../test/server.ts'

type User = ReturnType<typeof userEvent.setup>

const dispatcher = sessionWithRoles('Dispatcher')

async function open(served: Parameters<typeof serveDocuments>[0] = {}, as: Session = dispatcher) {
  const api = serveDocuments(served)
  const user = userEvent.setup()
  renderApp('/documents', { session: as })
  await screen.findByRole('row', { name: /BOL-13/ })
  return { api, user }
}

const row = (name: RegExp) => within(screen.getByRole('row', { name }))
const tile = (name: string) => within(screen.getByRole('group', { name }))
const dialog = () => within(screen.getByRole('dialog'))
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
const field = (label: string) => dialog().getByLabelText(new RegExp(`^${label}( \\(|$)`))
const options = (label: string) => within(field(label)).getAllByRole('option').map((option) => option.textContent)
const filter = (label: string) => screen.getByLabelText(label)
const press = (user: User, name: string) => user.click(dialog().getByRole('button', { name }))

async function openRow(user: User, code: string) {
  await user.click(within(screen.getByRole('row', { name: new RegExp(code) })).getAllByRole('cell')[1])
  await screen.findByRole('dialog', { name: code })
}

const pdf = (name = 'bol.pdf', type = 'application/pdf', size = 1000) =>
  new File([new Uint8Array(size)], name, { type })

describe('documents page', () => {
  describe('who may open it', () => {
    it.each(['Operations Management', 'Warehouse Management', 'Warehouse', 'Dispatcher', 'Customer Service'])(
      'given %s, offers Documents in the nav and lists them',
      async (role: string) => {
        await open({}, sessionWithRoles(role))

        expect(screen.getByRole('heading', { level: 1, name: 'Documents' })).toBeInTheDocument()
        expect(screen.getByRole('link', { name: 'Documents' })).toHaveAttribute('aria-current', 'page')
      },
    )

    it.each(['Accounting Operations', 'Accounting Management'])('given %s, lists documents but offers no way to change them', async (role: string) => {
      const { user } = await open({}, sessionWithRoles(role))

      expect(screen.queryByRole('button', { name: 'Add document' })).not.toBeInTheDocument()
      await openRow(user, 'LBL-14')

      expect(field('Type')).toBeDisabled()
      expect(field('Status')).toBeDisabled()
      expect(dialog().queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
    })
  })

  describe('list', () => {
    it('counts the requested, flagged and blocked documents', async () => {
      await open()

      expect(await tile('Requested').findByText('14')).toBeInTheDocument()
      expect(tile('Flagged').getByText('4')).toBeInTheDocument()
      expect(tile('Blocked').getByText('2')).toBeInTheDocument()
    })

    it('shows each document with its type, company, status and date', async () => {
      await open()

      expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
        'Document ID',
        'Type',
        'Company',
        'Status',
        'Created',
      ])
      const bill = row(/BOL-13/)
      for (const text of ['Bill of lading', 'Skybridge Air Cargo', 'Carrier', 'On file', '12 Nov 2026']) {
        expect(bill.getByText(text)).toBeInTheDocument()
      }
      expect(row(/LBL-14/).getByText('Client')).toBeInTheDocument()
      expect(row(/LBL-14/).getByText('Requested')).toBeInTheDocument()
    })

    it('links the ID to the file only when there is one', async () => {
      await open()

      const link = screen.getByRole('link', { name: 'BOL-13' })
      expect(link).toHaveAttribute('href', 'https://files.test/bol-13.pdf')
      expect(link).toHaveAttribute('download')
      expect(screen.queryByRole('link', { name: 'LBL-14' })).not.toBeInTheDocument()
    })

    it('given no documents, says so', async () => {
      serveDocuments({ rows: [] })
      renderApp('/documents', { session: dispatcher })

      expect(await screen.findByText('No documents yet.')).toBeInTheDocument()
    })

    it('given the server fails, says the documents could not be loaded', async () => {
      server.use(http.get('*/api/documents*', () => new HttpResponse(null, { status: 500 })))
      renderApp('/documents', { session: dispatcher })

      expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    })
  })

  describe('finding documents', () => {
    it('asks for the chosen type and typed ID together', async () => {
      const { api, user } = await open()

      await user.selectOptions(filter('Document type'), 'Shipping label')
      await user.type(filter('Document ID'), 'LBL-')

      await waitFor(() => expect(api.lastQuery()).toEqual({ page: '1', type: 'shipping label', id: 'LBL-' }))
    })

    it('waits for typing to pause before asking', async () => {
      const { api, user } = await open()
      const before = api.queries.length

      await user.type(filter('Client or carrier name'), 'Northline')

      await waitFor(() => expect(api.lastQuery()).toEqual({ page: '1', party: 'Northline' }))
      expect(api.queries.length).toBe(before + 1)
    })

    it('clears the type and ID when a name is typed, and the name when either is used', async () => {
      const { user } = await open()
      await user.selectOptions(filter('Document type'), 'Shipping label')
      await user.type(filter('Document ID'), 'LBL')

      await user.type(filter('Client or carrier name'), 'Maple')
      expect(filter('Document type')).toHaveValue('')
      expect(filter('Document ID')).toHaveValue('')

      await user.type(filter('Document ID'), 'B')
      expect(filter('Client or carrier name')).toHaveValue('')
    })

    it('given nothing matches, says so', async () => {
      const { user } = await open()
      server.use(http.get('*/api/documents', () => HttpResponse.json({ data: [], page: 1, pageSize: 10, total: 0, totalPages: 0 })))

      await user.type(filter('Client or carrier name'), 'zzz')

      expect(await screen.findByText('No documents match.')).toBeInTheDocument()
    })

    it('moves between pages, stopping at each end', async () => {
      const { api, user } = await open({ total: 27 })
      expect(screen.getByText('Showing 1–2 of 27 documents')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()

      await user.click(screen.getByRole('button', { name: 'Next' }))

      await waitFor(() => expect(api.lastQuery()).toEqual({ page: '2' }))
      expect(await screen.findByText('Showing 11–12 of 27 documents')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled()
    })
  })

  describe('editing', () => {
    it('shows the ID, type, company, shipment and status', async () => {
      const { user } = await open()

      await openRow(user, 'BOL-13')

      expect(field('Type')).toHaveValue('bill of lading')
      await waitFor(() => expect(field('Carrier')).toHaveValue('2'))
      expect(field('Status')).toHaveValue('on file')
      expect(screen.getByRole('dialog')).toHaveTextContent('ORD-12-34')
      expect(options('Status')).toEqual(['Requested', 'On file', 'Flagged', 'Blocked'])
    })

    it('opens from the keyboard', async () => {
      const { user } = await open()

      screen.getByRole('button', { name: 'Edit LBL-14' }).focus()
      await user.keyboard('{Enter}')

      expect(await screen.findByRole('dialog', { name: 'LBL-14' })).toBeInTheDocument()
    })

    it('saves only what changed, and updates the counts', async () => {
      const { api, user } = await open()
      await openRow(user, 'BOL-13')

      await user.selectOptions(field('Status'), 'Flagged')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves).toEqual([{ method: 'PATCH', path: '/documents/13', body: { status: 'flagged' } }])
      expect(await tile('Flagged').findByText('5')).toBeInTheDocument()
    })

    it("offers the new type's kind of company, and requires one", async () => {
      const { api, user } = await open()
      await openRow(user, 'BOL-13')

      await user.selectOptions(field('Type'), 'Packing list')
      await press(user, 'Save changes')
      expect(field('Client')).toHaveAccessibleDescription('Client is required.')
      expect(api.saves).toEqual([])

      await user.selectOptions(field('Client'), 'Maple & Birch Retail')
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves[0].body).toEqual({ type: 'packing list', clientId: 'c-maple' })
    })

    it('given the save fails, says so and keeps the changes', async () => {
      const { api, user } = await open()
      await openRow(user, 'BOL-13')
      api.failNextSave(500)

      await user.selectOptions(field('Status'), 'Blocked')
      await press(user, 'Save changes')

      expect(await dialog().findByRole('alert')).toHaveTextContent(/could not save/i)
      expect(field('Status')).toHaveValue('blocked')
    })

    it('given a chosen file, says it is not stored yet and sends only its name and type', async () => {
      const { api, user } = await open()
      await openRow(user, 'LBL-14')

      await user.upload(field('File'), pdf('label.pdf'))
      expect(dialog().getByText(/files aren.t stored yet/i)).toBeInTheDocument()
      await press(user, 'Save changes')

      await noDialog()
      expect(api.saves[0].body).toEqual({ file: { name: 'label.pdf', type: 'application/pdf' } })
    })

    it.each([
      ['of another kind', pdf('notes.docx', 'application/msword'), 'Choose a PDF, PNG or JPG file.'],
      ['over 20 MB', pdf('big.pdf', 'application/pdf', 20 * 1024 * 1024 + 1), 'The file must be 20 MB or smaller.'],
    ])('given a file %s, refuses it', async (_case: string, file: File, message: string) => {
      const { api } = await open()
      // Past the picker's own filter, as a drag or "all files" would be.
      const user = userEvent.setup({ applyAccept: false })
      await openRow(user, 'LBL-14')

      await user.upload(field('File'), file)
      await press(user, 'Save changes')

      expect(field('File')).toHaveAccessibleDescription(message)
      expect(api.saves).toEqual([])
    })
  })

  describe('adding', () => {
    it('creates a requested document for the chosen company', async () => {
      const { api, user } = await open()
      await user.click(screen.getByRole('button', { name: 'Add document' }))
      await screen.findByRole('dialog', { name: 'Add document' })
      expect(field('Status')).toHaveValue('requested')

      await user.selectOptions(field('Type'), 'Packing list')
      await waitFor(() => expect(options('Client')).toContain('Maple & Birch Retail'))
      await user.selectOptions(field('Client'), 'Maple & Birch Retail')
      await press(user, 'Add document')

      await noDialog()
      expect(api.saves).toEqual([
        { method: 'POST', path: '/documents', body: { type: 'packing list', status: 'requested', clientId: 'c-maple' } },
      ])
      expect(await screen.findByRole('row', { name: /PKL-99/ })).toBeInTheDocument()
    })

    it('asks for the type and company', async () => {
      const { api, user } = await open()
      await user.click(screen.getByRole('button', { name: 'Add document' }))

      await press(user, 'Add document')

      expect(field('Type')).toHaveAccessibleDescription('Type is required.')
      expect(api.saves).toEqual([])
    })
  })

  describe('in demo mode', () => {
    it('disables Add and says why', async () => {
      vi.stubEnv('VITE_DEMO_MODE', 'true')

      await open()

      expect(screen.getByRole('button', { name: 'Add document' })).toBeDisabled()
      expect(screen.getByText('Disabled in demo mode')).toBeInTheDocument()
    })

    it('offers no upload, saying files are not available', async () => {
      vi.stubEnv('VITE_DEMO_MODE', 'true')
      const { user } = await open()

      await openRow(user, 'LBL-14')

      expect(dialog().getByText('Files aren’t available in the demo.')).toBeInTheDocument()
      expect(dialog().queryByLabelText('File')).not.toBeInTheDocument()
    })
  })
})
