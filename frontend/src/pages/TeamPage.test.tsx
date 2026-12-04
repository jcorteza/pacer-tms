import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { Session } from '../auth/session.ts'
import { serveTeam } from '../test/api.ts'
import {
  accountingManagerSession,
  operationsManagerSession,
  operationsReportees,
  session,
  sessionWithRoles,
  warehouseManagerSession,
  warehouseReportees,
} from '../test/fixtures.ts'
import { renderApp } from '../test/render.tsx'
import { server } from '../test/server.ts'

const bothRolesSession = sessionWithRoles('Warehouse Management', 'Operations Management')
const everyone = [...warehouseReportees, ...operationsReportees]

/** Opens the Team page and waits for `firstName` to be listed. */
async function open(teamSession: Session, reportees: typeof everyone, firstName = reportees[0].firstName) {
  serveTeam(reportees)
  const user = userEvent.setup()
  renderApp('/team', { session: teamSession })
  await screen.findByRole('row', { name: new RegExp(firstName) })
  return user
}

const columns = () => screen.getAllByRole('columnheader').map((header) => header.textContent)
/** The first name on each body row, in order. */
const listed = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => everyone.find((p) => row.textContent?.includes(`${p.firstName} ${p.lastName}`))?.firstName)
const row = (name: string) => within(screen.getByRole('row', { name: new RegExp(name) }))
const search = () => screen.getByRole('searchbox', { name: 'Search team' })
const segment = (group: string, name: RegExp) => within(screen.getByRole('group', { name: group })).getByRole('button', { name })
const segmentLabels = (group: string) =>
  within(screen.getByRole('group', { name: group }))
    .getAllByRole('button')
    .map((button) => button.textContent?.replace(/\s+/g, ' ').trim())

describe('team page', () => {
  describe('given Warehouse Management', () => {
    it("lists each reportee's name and title under the page name and how many there are", async () => {
      await open(warehouseManagerSession, warehouseReportees)

      expect(screen.getByRole('heading', { level: 1, name: 'Team' })).toBeInTheDocument()
      expect(screen.getByText('2 reportees')).toBeInTheDocument()
      expect(columns()).toEqual(['Employee', 'Title'])
      expect(row('Aisha Bello').getByText('Receiving clerk')).toBeInTheDocument()
      expect(row('Jun Park').getByText('Dock loader')).toBeInTheDocument()
    })

    it('lists everyone who reports to them, whatever their role', async () => {
      await open(warehouseManagerSession, everyone)

      expect(listed()).toEqual(['Aisha', 'Jun', 'Gabriela', 'Ines', 'Lucy'])
    })

    it('given one reportee, counts them in the singular', async () => {
      await open(warehouseManagerSession, [warehouseReportees[0]])

      expect(screen.getByText('1 reportee')).toBeInTheDocument()
    })
  })

  describe('given Operations Management', () => {
    it('shows each reportee with their title, email, phone and location', async () => {
      await open(operationsManagerSession, operationsReportees)

      expect(columns()).toEqual(['Employee', 'Title', 'Email', 'Phone', 'Location'])
      const gabriela = row('Gabriela Santos')
      expect(gabriela.getByText('Carrier coordinator')).toBeInTheDocument()
      expect(gabriela.getByText('Northgate Depot')).toBeInTheDocument()
      expect(gabriela.getByRole('link', { name: 'gabriela.santos@larkspurfreight.test' })).toHaveAttribute(
        'href',
        'mailto:gabriela.santos@larkspurfreight.test',
      )
      expect(gabriela.getByRole('link', { name: '(312) 555-0164' })).toHaveAttribute('href', 'tel:3125550164')
    })

    it('given no phone, shows a dash and no empty phone link', async () => {
      await open(operationsManagerSession, operationsReportees)

      const lucy = row('Lucy Frost')
      expect(lucy.getByRole('cell', { name: '—' })).toBeInTheDocument()
      expect(lucy.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['mailto:lucy.frost@larkspurfreight.test'])
    })

    it('offers a filter for all and for each location, with how many are in each', async () => {
      await open(operationsManagerSession, operationsReportees)

      expect(segmentLabels('Filter by location')).toEqual(['All 3', 'Central DC 1', 'Corporate office 1', 'Northgate Depot 1'])
      expect(segment('Filter by location', /^All/)).toHaveAttribute('aria-pressed', 'true')
    })

    it('when a location is picked, lists only the people there, and All brings everyone back', async () => {
      const user = await open(operationsManagerSession, operationsReportees)

      await user.click(segment('Filter by location', /^Northgate Depot/))

      expect(listed()).toEqual(['Gabriela'])
      expect(segment('Filter by location', /^Northgate Depot/)).toHaveAttribute('aria-pressed', 'true')
      expect(segment('Filter by location', /^All/)).toHaveAttribute('aria-pressed', 'false')

      await user.click(segment('Filter by location', /^All/))
      expect(listed()).toEqual(['Gabriela', 'Ines', 'Lucy'])
    })

    it('applies the search and the location together, and says when nobody matches both', async () => {
      const user = await open(operationsManagerSession, operationsReportees)
      await user.click(segment('Filter by location', /^Northgate Depot/))

      await user.type(search(), 'dispatcher')

      expect(screen.getByText('No one matches this search and filter.')).toBeInTheDocument()
    })
  })

  describe('search', () => {
    it.each([
      ['name', 'jUN pa', ['Jun']],
      ['title', 'receiving', ['Aisha']],
    ])('matches on %s, ignoring case', async (_field: string, text: string, names: string[]) => {
      const user = await open(warehouseManagerSession, warehouseReportees)

      await user.type(search(), text)

      expect(listed()).toEqual(names)
    })

    it('given no match, says so', async () => {
      const user = await open(warehouseManagerSession, warehouseReportees)

      await user.type(search(), 'zzz')

      expect(screen.getByText('No one matches this search and filter.')).toBeInTheDocument()
    })
  })

  describe('given both Warehouse and Operations Management', () => {
    it('starts on the warehouse view: only reportees with the Warehouse role', async () => {
      await open(bothRolesSession, everyone)

      expect(segmentLabels('Team view')).toEqual(['Warehouse 2', 'Operations 3'])
      expect(segment('Team view', /^Warehouse/)).toHaveAttribute('aria-pressed', 'true')
      expect(columns()).toEqual(['Employee', 'Title'])
      expect(listed()).toEqual(['Aisha', 'Jun'])
      expect(screen.getByText('2 reportees')).toBeInTheDocument()
    })

    it('when switched to Operations, shows everyone else in the operations layout', async () => {
      const user = await open(bothRolesSession, everyone)

      await user.click(segment('Team view', /^Operations/))

      expect(columns()).toEqual(['Employee', 'Title', 'Email', 'Phone', 'Location'])
      expect(listed()).toEqual(['Gabriela', 'Ines', 'Lucy'])
      expect(screen.getByText('3 reportees')).toBeInTheDocument()
      expect(segmentLabels('Filter by location')).toEqual(['All 3', 'Central DC 1', 'Corporate office 1', 'Northgate Depot 1'])
    })

    it('lists a reportee who is a manager under Operations, even if they also hold the Warehouse role', async () => {
      const managing = { ...warehouseReportees[1], roles: ['Warehouse', 'Warehouse Management'] }
      const user = await open(bothRolesSession, [warehouseReportees[0], managing])

      expect(listed()).toEqual(['Aisha'])
      await user.click(segment('Team view', /^Operations/))

      expect(listed()).toEqual(['Jun'])
    })

    it('when switching views, starts the new one with no search or location filter', async () => {
      const user = await open(bothRolesSession, everyone)
      await user.click(segment('Team view', /^Operations/))
      await user.click(segment('Filter by location', /^Northgate Depot/))
      await user.type(search(), 'gab')

      await user.click(segment('Team view', /^Warehouse/))

      expect(search()).toHaveValue('')
      expect(listed()).toEqual(['Aisha', 'Jun'])
      await user.click(segment('Team view', /^Operations/))
      expect(segment('Filter by location', /^All/)).toHaveAttribute('aria-pressed', 'true')
    })

    it('given one view has nobody, shows the empty state there and still lets them switch', async () => {
      serveTeam(operationsReportees)
      const user = userEvent.setup()
      renderApp('/team', { session: bothRolesSession })
      expect(await screen.findByRole('heading', { name: 'No one reports to you yet' })).toBeInTheDocument()

      await user.click(segment('Team view', /^Operations/))

      expect(listed()).toEqual(['Gabriela', 'Ines', 'Lucy'])
    })
  })

  describe('loading', () => {
    it('reads every page of the list', async () => {
      serveTeam(warehouseReportees, { pageSize: 1 })
      renderApp('/team', { session: warehouseManagerSession })

      expect(await screen.findByRole('row', { name: /Jun Park/ })).toBeInTheDocument()
      expect(listed()).toEqual(['Aisha', 'Jun'])
    })

    it.each([
      ['Warehouse Management', warehouseManagerSession],
      ['Operations Management', operationsManagerSession],
    ])('given %s with no reportees, shows the empty state', async (_role: string, managerSession: Session) => {
      serveTeam([])
      renderApp('/team', { session: managerSession })

      expect(await screen.findByRole('heading', { name: 'No one reports to you yet' })).toBeInTheDocument()
      expect(screen.getByText('0 reportees')).toBeInTheDocument()
    })

    it('given the server fails, says the team could not be loaded', async () => {
      server.use(http.get('*/api/team', () => new HttpResponse(null, { status: 500 })))
      renderApp('/team', { session: warehouseManagerSession })

      expect(await screen.findByRole('alert')).toHaveTextContent(/could not load your team/i)
    })
  })

  describe('who may open it', () => {
    it.each([
      ['Accounting Management', accountingManagerSession],
      ['Dispatcher', session],
    ])('given only %s, shows the placeholder and requests nothing', async (_role: string, otherSession: Session) => {
      const api = serveTeam(everyone)
      renderApp('/team', { session: otherSession })

      expect(await screen.findByText(/nothing to see here/i)).toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 50)) // long enough for a stray request to show up
      expect(api.log).toHaveLength(0)
    })
  })
})
