import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from '../auth/session.ts'
import { serveSchedule, serveTeam } from '../test/api.ts'
import {
  accountingManagerSession,
  operationsManagerSession,
  operationsReportees,
  reportee,
  session,
  sessionWithRoles,
  warehouseManagerSession,
  warehouseReportees,
} from '../test/fixtures.ts'
import { renderApp } from '../test/render.tsx'
import { NOW, renoShift, renoWarehouse, renoWeek, saltLakeWarehouse, staff, WEEK } from '../test/schedule-fixtures.ts'
import { server } from '../test/server.ts'

const bothRolesSession = sessionWithRoles('Warehouse Management', 'Operations Management')
const everyone = [...warehouseReportees, ...operationsReportees]

beforeEach(() => {
  // Only the clock is faked, so waiting for the page still works.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  // The warehouse view asks for this week's schedule; nobody in these rows is on it unless a test says so.
  serveSchedule()
})
afterEach(() => vi.useRealTimers())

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
      expect(columns()).toEqual(['Employee', 'Title', 'Status', 'Overtime'])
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

    it('given no phone, says so and shows no empty phone link', async () => {
      await open(operationsManagerSession, operationsReportees)

      const lucy = row('Lucy Frost')
      expect(lucy.getByRole('cell', { name: 'No phone' })).toBeInTheDocument()
      expect(lucy.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['mailto:lucy.frost@larkspurfreight.test'])
    })

    it('offers a filter for all, corporate and warehouse, with how many are in each', async () => {
      await open(operationsManagerSession, operationsReportees)

      expect(segmentLabels('Filter by location')).toEqual(['All 3', 'Corporate 1', 'Warehouse 2'])
      expect(segment('Filter by location', /^All/)).toHaveAttribute('aria-pressed', 'true')
    })

    it('given Warehouse, lists the people at any warehouse, and All brings everyone back', async () => {
      const user = await open(operationsManagerSession, operationsReportees)

      await user.click(segment('Filter by location', /^Warehouse/))

      expect(listed()).toEqual(['Gabriela', 'Ines']) // Northgate Depot and Central DC
      expect(segment('Filter by location', /^Warehouse/)).toHaveAttribute('aria-pressed', 'true')
      expect(segment('Filter by location', /^All/)).toHaveAttribute('aria-pressed', 'false')

      await user.click(segment('Filter by location', /^All/))
      expect(listed()).toEqual(['Gabriela', 'Ines', 'Lucy'])
    })

    it('given Corporate, lists only the people at the corporate office', async () => {
      const user = await open(operationsManagerSession, operationsReportees)

      await user.click(segment('Filter by location', /^Corporate/))

      expect(listed()).toEqual(['Lucy'])
    })

    it('applies the search and the location together, and says when nobody matches both', async () => {
      const user = await open(operationsManagerSession, operationsReportees)
      await user.click(segment('Filter by location', /^Corporate/))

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
      expect(columns()).toEqual(['Employee', 'Title', 'Status', 'Overtime'])
      expect(listed()).toEqual(['Aisha', 'Jun'])
      expect(screen.getByText('2 reportees')).toBeInTheDocument()
    })

    it('when switched to Operations, shows everyone else in the operations layout', async () => {
      const user = await open(bothRolesSession, everyone)

      await user.click(segment('Team view', /^Operations/))

      expect(columns()).toEqual(['Employee', 'Title', 'Email', 'Phone', 'Location'])
      expect(listed()).toEqual(['Gabriela', 'Ines', 'Lucy'])
      expect(screen.getByText('3 reportees')).toBeInTheDocument()
      expect(segmentLabels('Filter by location')).toEqual(['All 3', 'Corporate 1', 'Warehouse 2'])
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
      await user.click(segment('Filter by location', /^Corporate/))
      await user.type(search(), 'lucy')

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

  describe('status and overtime', () => {
    const member = (id: string, firstName: string, lastName: string) => ({ id, firstName, lastName, title: 'Picker / packer' })
    const rosa = { ...member('s-rosa', 'Rosa', 'Delgado'), currentStatus: 'off' }
    const mei = { ...member('s-mei', 'Mei', 'Lin'), currentStatus: 'training' }

    /** Mei works six days of 8h: 48h. */
    const saltLakeWeek = {
      warehouse: saltLakeWarehouse,
      weekStart: WEEK,
      staff: [rosa, mei],
      shifts: [16, 17, 18, 19, 20, 21].map((date, i) => ({
        id: 100 + i,
        userId: mei.id,
        preset: 'early',
        ...renoShift(`2026-11-${date}`, '05:00', '13:00'),
      })),
      timeOff: [],
    }

    const asReportee = (person: { id: string; firstName: string; lastName: string; title: string }, location: string) =>
      reportee(person.id, person.firstName, person.lastName, person.title, 'Warehouse', location, null)

    /** Everyone on both sites' schedules reports to the signed-in manager. */
    const team = [
      ...staff.map((person) => asReportee(person, renoWarehouse.name)),
      asReportee(rosa, saltLakeWarehouse.name),
      asReportee(mei, saltLakeWarehouse.name),
    ]

    type Served = Parameters<typeof serveSchedule>[0] & { reportees?: typeof everyone }

    /** Opens Team with both sites' weeks and waits for the statuses. */
    async function openWithSchedule({ reportees = team, weeks = [renoWeek, saltLakeWeek], ...served }: Served = {}) {
      serveTeam(reportees)
      const schedule = serveSchedule({ warehouses: [renoWarehouse, saltLakeWarehouse], weeks, ...served })
      const user = userEvent.setup()
      renderApp('/team', { session: warehouseManagerSession })
      await screen.findByRole('button', { name: /^Working [1-9]/ })
      return { user, schedule }
    }

    /** The Status and Overtime cells of someone's row. */
    const cell = (name: string, column: 'Status' | 'Overtime') => row(name).getAllByRole('cell')[column === 'Status' ? 2 : 3]
    const names = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((tableRow) => team.find((p) => tableRow.textContent?.includes(`${p.firstName} ${p.lastName}`))?.firstName)

    it("asks each of the manager's warehouses for this week, and gives everyone their status now", async () => {
      const { schedule } = await openWithSchedule()

      expect(schedule.weekRequests()).toEqual(
        expect.arrayContaining([
          { warehouseId: '1', week: WEEK },
          { warehouseId: '2', week: WEEK },
        ]),
      )
      expect(cell('Alina Petrov', 'Status')).toHaveTextContent(/^On shift$/)
      expect(cell('Jamal Brooks', 'Status')).toHaveTextContent(/^On lunch$/)
      expect(cell('Ben Carter', 'Status')).toHaveTextContent(/^On break$/)
      expect(cell('Rosa Delgado', 'Status')).toHaveTextContent(/^Off$/)
      expect(cell('Mei Lin', 'Status')).toHaveTextContent(/^Training$/)
    })

    it('given vacation today, shows it over the stored status with the dates they are out', async () => {
      await openWithSchedule()

      expect(within(cell('Sofia Marin', 'Status')).getByText('On vacation')).toBeInTheDocument()
      expect(within(cell('Sofia Marin', 'Status')).getByText('17–18 Nov 2026')).toBeInTheDocument()
    })

    it('given leave today, shows its dates too', async () => {
      const onLeave = { ...renoWeek, timeOff: [{ userId: 's-alina', type: 'leave', startDate: '2026-11-17', endDate: '2026-11-17' }] }

      await openWithSchedule({ weeks: [onLeave, saltLakeWeek] })

      expect(within(cell('Alina Petrov', 'Status')).getByText('On leave')).toBeInTheDocument()
      expect(within(cell('Alina Petrov', 'Status')).getByText('17 Nov 2026')).toBeInTheDocument()
    })

    it('given sick today, says only that they called in', async () => {
      await openWithSchedule()

      expect(cell('Kenji Tanaka', 'Status')).toHaveTextContent(/^Called in$/)
    })

    it("goes by the warehouse's date, not the viewer's", async () => {
      // Sunday 22 at both sites, already Monday 23 in Tokyo.
      vi.setSystemTime(new Date('2026-11-23T05:00:00.000Z'))
      const sunday = { ...renoWeek, timeOff: [{ userId: 's-jamal', type: 'vacation', startDate: '2026-11-22', endDate: '2026-11-22' }] }

      const { schedule } = await openWithSchedule({ weeks: [sunday, saltLakeWeek] })

      expect(within(cell('Jamal Brooks', 'Status')).getByText('On vacation')).toBeInTheDocument()
      expect(schedule.weekRequests().map((request) => request.week)).toEqual([WEEK, WEEK])
    })

    it("shows hours over 40 as a link to that person's week, at their warehouse", async () => {
      await openWithSchedule()

      for (const [name, warehouse, id] of [
        ['Ben Carter', '1', 's-ben'],
        ['Mei Lin', '2', 's-mei'],
      ]) {
        const link = row(name).getByRole('link', { name: '8 hours of overtime scheduled this week. Open schedule' })
        expect(link).toHaveTextContent('+8h')
        const url = new URL(link.getAttribute('href')!, 'http://pacer.test')
        expect(url.pathname).toBe('/schedule')
        expect(Object.fromEntries(url.searchParams)).toEqual({ warehouse, week: WEEK, employee: id })
      }
    })

    it('given two warehouses with the same name, reads each person from their own', async () => {
      const twin = { ...saltLakeWarehouse, name: renoWarehouse.name }
      // Mei has since moved here from the first warehouse, and is still on its week.
      const first = { ...renoWeek, staff: [...staff, { ...mei, currentStatus: 'off' }] }
      const reportees = [...team.slice(0, -1), reportee(mei.id, mei.firstName, mei.lastName, mei.title, 'Warehouse', twin.name, null, twin.id)]

      await openWithSchedule({ reportees, warehouses: [renoWarehouse, twin], weeks: [first, { ...saltLakeWeek, warehouse: twin }] })

      expect(cell('Mei Lin', 'Status')).toHaveTextContent(/^Training$/)
      expect(row('Mei Lin').getByRole('link').getAttribute('href')).toContain('warehouse=2')
    })

    it('given 40 hours or fewer, says there is no overtime', async () => {
      await openWithSchedule()

      expect(cell('Alina Petrov', 'Overtime')).toHaveTextContent(/^None$/) // exactly 40h
      expect(cell('Sofia Marin', 'Overtime')).toHaveTextContent(/^None$/) // 32h
    })

    it('given a reportee who is on no schedule, says so and counts them only under All', async () => {
      const dispatcher = operationsReportees[0]

      await openWithSchedule({ reportees: [...team, dispatcher] })

      expect(cell('Gabriela Santos', 'Status')).toHaveTextContent(/^No status$/)
      expect(cell('Gabriela Santos', 'Overtime')).toHaveTextContent(/^Not available$/)
      expect(segmentLabels('Filter by status')).toEqual(['All 8', 'Working 2', 'Break or lunch 2', 'Off 1', 'Unavailable 2'])
    })

    it.each([
      [/^Working/, ['Alina', 'Mei']],
      [/^Break or lunch/, ['Jamal', 'Ben']],
      [/^Off/, ['Rosa']],
      [/^Unavailable/, ['Sofia', 'Kenji']],
    ])('filters by status: %s', async (label: RegExp, expected: string[]) => {
      const { user } = await openWithSchedule()

      await user.click(segment('Filter by status', label))

      expect(names()).toEqual(expected)
      expect(segment('Filter by status', label)).toHaveAttribute('aria-pressed', 'true')
      await user.click(segment('Filter by status', /^All/))
      expect(names()).toHaveLength(team.length)
    })

    it('applies the search and the status together, and says when nobody matches both', async () => {
      const { user } = await openWithSchedule()
      await user.click(segment('Filter by status', /^Working/))

      await user.type(search(), 'mei')
      expect(names()).toEqual(['Mei'])

      await user.clear(search())
      await user.type(search(), 'rosa')
      expect(screen.getByText('No one matches this search and filter.')).toBeInTheDocument()
    })

    it('given the schedule cannot be loaded, still lists the team and says what is missing', async () => {
      serveTeam(team)
      server.use(http.get('*/api/schedule/warehouses', () => new HttpResponse(null, { status: 500 })))
      renderApp('/team', { session: warehouseManagerSession })

      expect(await screen.findByRole('alert')).toHaveTextContent(/could not load statuses and overtime/i)
      expect(cell('Ben Carter', 'Status')).toHaveTextContent(/^No status$/)
      expect(cell('Ben Carter', 'Overtime')).toHaveTextContent(/^Not available$/)
    })

    it('given only the operations layout, asks for no schedule', async () => {
      serveTeam(operationsReportees)
      const schedule = serveSchedule()
      renderApp('/team', { session: operationsManagerSession })
      await screen.findByRole('row', { name: /Lucy Frost/ })
      await new Promise((resolve) => setTimeout(resolve, 50)) // long enough for a stray request to show up

      expect(schedule.log).toHaveLength(0)
    })
  })
})
