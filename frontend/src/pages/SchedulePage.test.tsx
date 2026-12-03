import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from '../auth/session.ts'
import { serveSchedule } from '../test/api.ts'
import { accountingManagerSession, operationsManagerSession, session, warehouseManagerSession } from '../test/fixtures.ts'
import { currentLocation, renderApp } from '../test/render.tsx'
import { NOW, reno, renoWarehouse, renoWeek, saltLakeWarehouse, emptyWeek } from '../test/schedule-fixtures.ts'
import { server } from '../test/server.ts'

beforeEach(() => {
  // Only the clock is faked, so waiting for the page still works.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

type Options = Parameters<typeof serveSchedule>[0] & { route?: string; as?: Session }

/** Opens the Schedule page and waits for the calendar. */
async function open({ route = '/schedule', as = warehouseManagerSession, ...served }: Options = {}) {
  const api = serveSchedule(served)
  const user = userEvent.setup()
  renderApp(route, { session: as })
  await screen.findByRole('region', { name: 'Weekly calendar' })
  return { api, user }
}

const calendar = () => within(screen.getByRole('region', { name: 'Weekly calendar' }))
const day = (name: string) => within(calendar().getByRole('group', { name }))
/** A block of shifts in one day, named by its preset or its times, then its hours: "Early 05:00–13:00". */
const block = (dayName: string, name: RegExp) => within(day(dayName).getByRole('group', { name }))
const blockNames = (dayName: string, name: RegExp) =>
  block(dayName, name)
    .getAllByRole('listitem')
    .map((item) => item.textContent?.trim())
const hoursList = () => within(screen.getByRole('region', { name: 'Hours this week' }))
const hoursRow = (name: string) => hoursList().getByRole('button', { name: new RegExp(name) })
const summary = () => within(screen.getByRole('region', { name: 'Employee summary' }))

describe('schedule page', () => {
  describe('who may open it', () => {
    it.each([
      ['Warehouse Management', warehouseManagerSession],
      ['Operations Management', operationsManagerSession],
    ])('given %s, offers Schedule in the nav and shows the page', async (_role: string, as: Session) => {
      await open({ as })

      expect(screen.getByRole('heading', { level: 1, name: 'Schedule' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Schedule' })).toHaveAttribute('aria-current', 'page')
    })

    it.each([
      ['Accounting Management', accountingManagerSession],
      ['Dispatcher', session],
    ])('given only %s, hides it from the nav, shows the placeholder and requests nothing', async (_role: string, as: Session) => {
      const api = serveSchedule()
      renderApp('/schedule', { session: as })

      expect(await screen.findByText(/nothing to see here/i)).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Schedule' })).not.toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 50)) // long enough for a stray request to show up
      expect(api.log).toHaveLength(0)
    })

    it('given no assigned warehouse, says so', async () => {
      serveSchedule({ warehouses: [] })
      renderApp('/schedule', { session: warehouseManagerSession })

      expect(await screen.findByRole('heading', { name: 'No warehouses are assigned to you' })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Weekly calendar' })).not.toBeInTheDocument()
    })

    it('given the server fails, says the schedule could not be loaded', async () => {
      server.use(http.get('*/api/schedule/*', () => new HttpResponse(null, { status: 500 })))
      renderApp('/schedule', { session: warehouseManagerSession })

      expect(await screen.findByRole('alert')).toHaveTextContent(/could not load the schedule/i)
    })
  })

  describe('choosing a warehouse', () => {
    it('given one warehouse, offers no switcher', async () => {
      await open({ warehouses: [renoWarehouse] })

      expect(screen.queryByLabelText(/^warehouse/i)).not.toBeInTheDocument()
    })

    it('given several, when another is picked, loads its week and keeps it in the address', async () => {
      const { api, user } = await open({
        warehouses: [renoWarehouse, saltLakeWarehouse],
        weeks: [renoWeek, emptyWeek(saltLakeWarehouse)],
      })

      await user.selectOptions(screen.getByLabelText(/^warehouse/i), 'Salt Lake Cross-Dock')

      expect(await screen.findByText(/^Salt Lake Cross-Dock · 5 employees/)).toBeInTheDocument()
      expect(api.weekRequests()).toContainEqual({ warehouseId: '2', week: '2026-11-16' })
      expect(currentLocation().search).toContain('warehouse=2')
    })

    it('given a warehouse in the address that they may not see, shows their first one', async () => {
      const { api } = await open({ route: '/schedule?warehouse=99', warehouses: [renoWarehouse] })

      expect(screen.getByText('Reno Distribution Center · 5 employees')).toBeInTheDocument()
      expect(api.weekRequests().map((r) => r.warehouseId)).toEqual(['1'])
    })
  })

  describe('the team week', () => {
    it("opens on this week by the warehouse's clock, with today marked", async () => {
      const { api } = await open()

      expect(api.weekRequests()).toEqual([{ warehouseId: '1', week: '2026-11-16' }])
      expect(screen.getByText('16–22 Nov 2026')).toBeInTheDocument()
      expect(calendar().getByRole('group', { name: 'Tue 17' })).toHaveAttribute('aria-current', 'date')
      expect(calendar().getByRole('group', { name: 'Wed 18' })).not.toHaveAttribute('aria-current')
    })

    it("given Sunday evening at the warehouse, when it's already Monday in Tokyo and UTC, stays on the ending week", async () => {
      vi.setSystemTime(new Date('2026-11-23T02:00:00.000Z')) // Sun 22, 18:00 in Reno
      const { api } = await open()

      expect(api.weekRequests()).toEqual([{ warehouseId: '1', week: '2026-11-16' }])
      expect(calendar().getByRole('group', { name: 'Sun 22' })).toHaveAttribute('aria-current', 'date')
    })

    it.each([
      ['Previous week', '2026-11-09', '9–15 Nov 2026'],
      ['Next week', '2026-11-23', '23–29 Nov 2026'],
    ])('when %s is pressed, loads that week and keeps it in the address', async (button, week, label) => {
      const { api, user } = await open({ weeks: [renoWeek, emptyWeek(renoWarehouse, week)] })

      await user.click(screen.getByRole('button', { name: button }))

      expect(await screen.findByText(label)).toBeInTheDocument()
      expect(api.weekRequests().at(-1)).toEqual({ warehouseId: '1', week })
      expect(currentLocation().search).toContain(`week=${week}`)
    })

    it('given a date in the address that is not a Monday, shows the week holding it', async () => {
      const { api } = await open({ route: '/schedule?week=2026-11-19' })

      expect(api.weekRequests()).toEqual([{ warehouseId: '1', week: '2026-11-16' }])
    })

    it('given a date in the address that does not exist, shows this week instead of failing', async () => {
      const { api } = await open({ route: '/schedule?week=2026-02-30' })

      expect(api.weekRequests()).toEqual([{ warehouseId: '1', week: '2026-11-16' }])
    })

    it('groups people into blocks, listing first names alphabetically', async () => {
      await open()

      expect(blockNames('Mon 16', /^Early 05:00–13:00/)).toEqual(['Alina', 'Ben'])
      expect(blockNames('Mon 16', /^Late 13:00–21:00/)).toEqual(['Kenji', 'Sofia'])
    })

    it("keeps an adjusted person in their preset's block, with a clock that opens their week", async () => {
      const { user } = await open()
      const wedMid = block('Wed 18', /^Mid 09:00–17:00/)
      expect(wedMid.getByText('Kenji')).toBeInTheDocument()
      expect(day('Wed 18').queryByRole('group', { name: /07:00/ })).not.toBeInTheDocument()
      expect(wedMid.queryByRole('link', { name: /Jamal/ })).not.toBeInTheDocument()

      await user.click(wedMid.getByRole('link', { name: 'Kenji Tanaka has adjusted hours' }))

      expect(screen.getByText(/Showing Kenji Tanaka only/)).toBeInTheDocument()
      expect(currentLocation().search).toContain('employee=s-kenji')
    })

    it('shows a double as the same person in both blocks', async () => {
      await open()

      expect(blockNames('Wed 18', /^Early/)).toContain('Ben')
      expect(blockNames('Wed 18', /^Late/)).toEqual(['Ben'])
    })

    it('shows each day against the people needed, short whenever a preset has an open slot', async () => {
      await open()

      for (const [name, count, caption] of [
        ['Mon 16', '5 of 4', '1 over'],
        ['Tue 17', '3 of 4', '1 open'],
        ['Wed 18', '4 of 4', 'Covered'],
        ['Thu 19', '4 of 4', '1 open'],
        ['Sat 21', '2 of 2', 'Covered'],
        ['Sun 22', '1 of 2', '1 open'],
      ]) {
        expect(day(name).getByText(count)).toBeInTheDocument()
        expect(day(name).getByText(caption)).toBeInTheDocument()
      }
    })

    it('draws each open slot in its preset block, even one nobody is on', async () => {
      await open()

      expect(blockNames('Thu 19', /^Early/)).toEqual(['Ben', 'Open'])
      expect(blockNames('Tue 17', /^Late/)).toEqual(['Open'])
      expect(blockNames('Mon 16', /^Early/)).not.toContain('Open')
    })

    it('keeps someone who called in on the calendar, with their name crossed out', async () => {
      await open()

      const kenji = block('Tue 17', /^Mid/)
        .getAllByRole('listitem')
        .find((item) => item.textContent?.includes('Kenji'))!
      expect(within(kenji).getByText('Kenji').tagName).toBe('S')
      expect(kenji).toHaveTextContent('called in') // said aloud too, since a line through may not be
      expect(kenji).not.toHaveTextContent(/sick/i)
      expect(within(kenji).queryByRole('img')).not.toBeInTheDocument()
      expect(block('Mon 16', /^Late/).getByText('Kenji').tagName).not.toBe('S')
    })

    it('warns which days are short and who called in on them, without saying why', async () => {
      await open()

      const warning = screen.getByText(/open shifts to fill/i).closest('[role="status"]')
      expect(warning).toHaveTextContent('Tue 17, Thu 19 and Sun 22 have open shifts to fill.')
      expect(warning).toHaveTextContent('Kenji Tanaka called in on Tue 17.')
    })

    it('given every slot is filled, shows no warning', async () => {
      const filled = Array.from({ length: 7 }, (_, i) => {
        const weekend = i > 4
        const slots = weekend
          ? ([['s-ben', 'early', '05:00', '13:00'], ['s-alina', 'late', '13:00', '21:00']] as const)
          : ([['s-ben', 'early', '05:00', '13:00'], ['s-alina', 'early', '05:00', '13:00'], ['s-jamal', 'mid', '09:00', '17:00'], ['s-kenji', 'late', '13:00', '21:00']] as const)
        return slots.map(([userId, preset, from, to], j) => ({
          id: i * 10 + j,
          userId,
          preset,
          startsAt: reno(`2026-11-${16 + i}`, from),
          endsAt: reno(`2026-11-${16 + i}`, to),
        }))
      }).flat()
      await open({ weeks: [{ ...emptyWeek(), shifts: filled }] })

      expect(screen.queryByText(/open shifts to fill/i)).not.toBeInTheDocument()
      expect(calendar().queryByText('Open')).not.toBeInTheDocument()
    })
  })

  describe('an unscheduled week', () => {
    const openUnscheduled = () => open({ route: '/schedule?week=2026-11-23', weeks: [emptyWeek(renoWarehouse, '2026-11-23')] })

    it('says nothing is scheduled and how many shifts are needed', async () => {
      await openUnscheduled()

      expect(screen.getByText('Reno Distribution Center · 5 employees · Not scheduled · 24 shifts to fill')).toBeInTheDocument()
      const note = screen.getByText(/nothing is scheduled for 23–29 Nov/i).closest('[role="status"]')
      expect(note).toHaveTextContent('24 shifts are needed across Early, Mid and Late.')
      expect(screen.getByText('Early 12 · Mid 5 · Late 7')).toBeInTheDocument()
      expect(screen.queryByText(/open shifts to fill/i)).not.toBeInTheDocument()
    })

    it('shows every slot open', async () => {
      await openUnscheduled()

      expect(day('Mon 23').getByText('0 of 4')).toBeInTheDocument()
      expect(blockNames('Mon 23', /^Early/)).toEqual(['Open', 'Open'])
      expect(blockNames('Mon 23', /^Mid/)).toEqual(['Open'])
      expect(day('Sat 28').queryByRole('group', { name: /^Mid/ })).not.toBeInTheDocument()
    })
  })

  describe('hours this week', () => {
    it.each([
      ['Ben Carter', '48h', '+8h overtime'],
      ['Alina Petrov', '40h', '8h leave'],
      ['Sofia Marin', '32h', '16h vacation'],
    ])('shows %s with %s and "%s"', async (name, hours, note) => {
      await open()

      expect(within(hoursRow(name)).getByText(hours)).toBeInTheDocument()
      expect(within(hoursRow(name)).getByText(note)).toBeInTheDocument()
    })

    it("counts a sick day's shift toward the total", async () => {
      await open()

      expect(within(hoursRow('Kenji Tanaka')).getByText('37h')).toBeInTheDocument()
    })

    it('shows no overtime at exactly 40 hours', async () => {
      await open()

      expect(within(hoursRow('Jamal Brooks')).queryByText(/overtime/)).not.toBeInTheDocument()
    })
  })

  describe('time off', () => {
    it('offers no way to add or change it', async () => {
      await open({ route: '/schedule?employee=s-sofia' })

      expect(screen.queryByRole('button', { name: /^(add|mark|edit|remove).*(time off|vacation|leave|sick)/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
      expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    })
  })

  describe('one employee', () => {
    it('when someone is picked, shows only their week and keeps them in the address', async () => {
      const { user } = await open()

      await user.click(hoursRow('Ben Carter'))

      expect(screen.getByText(/Showing Ben Carter only/)).toBeInTheDocument()
      expect(currentLocation().search).toContain('employee=s-ben')
      expect(calendar().queryByText('Alina')).not.toBeInTheDocument()
    })

    it("when the X on the employee's summary is pressed, returns to the team week", async () => {
      const { user } = await open({ route: '/schedule?employee=s-ben' })

      await user.click(summary().getByRole('link', { name: 'Show everyone' }))

      expect(blockNames('Mon 16', /^Early/)).toEqual(['Alina', 'Ben'])
      expect(currentLocation().search).not.toContain('employee')
    })

    it('can switch straight to someone else', async () => {
      const { user } = await open({ route: '/schedule?employee=s-ben' })

      await user.click(within(screen.getByRole('region', { name: 'Employees' })).getByRole('button', { name: /Sofia Marin/ }))

      expect(screen.getByText(/Showing Sofia Marin only/)).toBeInTheDocument()
      expect(currentLocation().search).toContain('employee=s-sofia')
    })

    it('summarises their week', async () => {
      await open({ route: '/schedule?employee=s-ben' })

      expect(summary().getByRole('heading', { level: 2, name: 'Ben Carter' })).toBeInTheDocument()
      expect(summary().getByText('Shift lead')).toBeInTheDocument()
      expect(summary().getByText('On break')).toBeInTheDocument()
      expect(summary().getByText('48h')).toBeInTheDocument()
      expect(summary().getByText('6')).toBeInTheDocument() // shifts, counting both halves of the double
      expect(summary().getByText('+8h overtime')).toBeInTheDocument()
    })

    it.each([
      ['s-sofia', 'On vacation', '16h vacation'],
      ['s-kenji', 'Called in', '3h under'],
    ])("takes %s's status from today's time off", async (id, status, detail) => {
      await open({ route: `/schedule?employee=${id}` })

      expect(summary().getByText(status)).toBeInTheDocument()
      expect(summary().getByText(detail)).toBeInTheDocument()
    })

    it('given exactly 40 hours, says they are on target', async () => {
      await open({ route: '/schedule?employee=s-jamal' })

      expect(summary().getByText('On target')).toBeInTheDocument()
    })

    it("shows each day's hours, and marks the days past 40 hours", async () => {
      await open({ route: '/schedule?employee=s-ben' })

      expect(day('Wed 18').getByText('16h')).toBeInTheDocument()
      expect(day('Wed 18').getByText('Early + Late')).toBeInTheDocument()
      expect(day('Mon 16').queryByText(/overtime/)).not.toBeInTheDocument()
      expect(day('Thu 19').queryByText(/overtime/)).not.toBeInTheDocument() // reaches 40h exactly
      expect(day('Fri 20').getByText(/overtime/)).toBeInTheDocument()
      expect(day('Sat 21').getByText('Not scheduled')).toBeInTheDocument()
    })

    it('shows an adjusted shift at its real hours, with the preset it came from', async () => {
      await open({ route: '/schedule?employee=s-kenji' })

      expect(day('Wed 18').getByRole('group', { name: 'Mid, adjusted 07:00–12:00' })).toBeInTheDocument()
      expect(day('Wed 18').getByText('Mid · adjusted')).toBeInTheDocument()
      expect(day('Mon 16').queryByText(/adjusted/)).not.toBeInTheDocument()
    })

    it('counts adjusted shifts, tags who has them and explains the style', async () => {
      await open({ route: '/schedule?employee=s-kenji' })

      expect(summary().getByText('Adjusted shifts').parentElement).toHaveTextContent('1')
      const employees = within(screen.getByRole('region', { name: 'Employees' }))
      expect(within(employees.getByRole('button', { name: /Kenji/ })).getByText('Adjusted')).toBeInTheDocument()
      expect(within(employees.getByRole('button', { name: /Ben/ })).queryByText('Adjusted')).not.toBeInTheDocument()
      expect(calendar().getByText('Adjusted hours')).toBeInTheDocument()
    })

    it('given no adjusted shifts, leaves the count out', async () => {
      await open({ route: '/schedule?employee=s-ben' })

      expect(summary().queryByText('Adjusted shifts')).not.toBeInTheDocument()
    })

    it('flags a shift that runs past midnight on the day it starts', async () => {
      const overnight = { id: 900, userId: 's-ben', preset: 'late', startsAt: reno('2026-11-17', '18:00'), endsAt: reno('2026-11-18', '02:00') }
      await open({ route: '/schedule?employee=s-ben', weeks: [{ ...emptyWeek(), shifts: [overnight] }] })

      expect(day('Tue 17').getByRole('group', { name: 'Late, adjusted 18:00–02:00 +1' })).toBeInTheDocument()
      expect(day('Wed 18').queryByRole('group', { name: /18:00/ })).not.toBeInTheDocument()
    })

    it('shows time off on its days', async () => {
      await open({ route: '/schedule?employee=s-sofia' })

      expect(day('Tue 17').getAllByText('On vacation')).not.toHaveLength(0)
      expect(day('Tue 17').getByText('Not working')).toBeInTheDocument()
    })

    it('keeps the shift visible on a day they called in, crossed out', async () => {
      await open({ route: '/schedule?employee=s-kenji' })

      expect(day('Tue 17').getByRole('group', { name: /^Mid/ })).toBeInTheDocument()
      expect(day('Tue 17').getByText('09:00–17:00').closest('s')).toBeInTheDocument()
      expect(day('Tue 17').getByText('called in')).toBeInTheDocument()
      expect(day('Tue 17').queryByText(/sick/i)).not.toBeInTheDocument()
    })

    it('given someone in the address who is not on this schedule, shows the team week', async () => {
      await open({ route: '/schedule?employee=nobody' })

      expect(screen.queryByRole('region', { name: 'Employee summary' })).not.toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Hours this week' })).toBeInTheDocument()
    })
  })
})
