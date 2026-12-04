import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serveSchedule } from '../test/api.ts'
import { warehouseManagerSession } from '../test/fixtures.ts'
import { renderApp } from '../test/render.tsx'
import { emptyWeek, NOW, reno, renoWarehouse, renoWeek } from '../test/schedule-fixtures.ts'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW) // Tue 17 Nov
})
afterEach(() => vi.useRealTimers())

async function open(route = '/schedule') {
  const api = serveSchedule()
  const user = userEvent.setup()
  renderApp(route, { session: warehouseManagerSession })
  await screen.findByRole('region', { name: 'Weekly calendar' })
  return { api, user }
}

async function editBen() {
  const context = await open('/schedule?employee=s-ben')
  await context.user.click(screen.getByRole('button', { name: "Edit Ben's schedule" }))
  return context
}

async function editTeam() {
  const context = await open()
  await context.user.click(screen.getByRole('button', { name: 'Edit schedule' }))
  return context
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const calendar = () => within(screen.getByRole('region', { name: 'Weekly calendar' }))
const day = (name: string) => within(calendar().getByRole('group', { name }))
const dayPanel = () => within(screen.getByRole('region', { name: 'Edit day' }))
const shiftPanel = () => within(screen.getByRole('region', { name: 'Edit shift' }))
/** One shift's entry in the day panel. */
const shiftItem = (name: RegExp) => within(dayPanel().getByRole('group', { name }))
const save = () => button('Save changes')

describe('getting into edit mode', () => {
  it('opens the team editor, hiding the week arrows', async () => {
    const { user } = await open()

    await user.click(button('Edit schedule'))

    expect(screen.getByRole('heading', { level: 1, name: 'Edit schedule' })).toBeInTheDocument()
    expect(screen.getByText(/No unsaved changes/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next week' })).not.toBeInTheDocument()
  })

  it('names the employee being edited', async () => {
    await editBen()

    expect(screen.getByRole('heading', { level: 1, name: "Edit Ben's schedule" })).toBeInTheDocument()
    expect(screen.getByText(/Editing Ben Carter only/)).toBeInTheDocument()
  })

  it('offers no editing for a week that is entirely past', async () => {
    serveSchedule({ weeks: [emptyWeek(renoWarehouse, '2026-11-09')] })
    renderApp('/schedule?week=2026-11-09', { session: warehouseManagerSession })
    await screen.findByRole('region', { name: 'Weekly calendar' })

    expect(screen.queryByRole('button', { name: 'Edit schedule' })).not.toBeInTheDocument()
  })

  it('offers nothing to edit on a past day, which also cannot be copied to', async () => {
    const { user } = await editBen()

    expect(day('Mon 16').queryByRole('button')).not.toBeInTheDocument()
    await user.click(button('Edit Wed 18 Early shift'))
    expect(dayPanel().getByRole('checkbox', { name: 'Mon' })).toBeDisabled()
  })
})

describe('editing one employee', () => {
  it("lists the day's shifts with their week's total", async () => {
    const { user } = await editBen()

    await user.click(button('Edit Wed 18 Early shift'))

    expect(dayPanel().getByRole('heading', { name: 'Wed 18 · Ben Carter' })).toBeInTheDocument()
    expect(dayPanel().getByText('48h')).toBeInTheDocument()
    expect(shiftItem(/^Early/).getByText('05:00–13:00 · 8h')).toBeInTheDocument()
    expect(shiftItem(/^Late/).getByText('13:00–21:00 · 8h')).toBeInTheDocument()
  })

  it('adds a preset to an empty day, once, updating hours and warning about overtime before saving', async () => {
    const { user } = await editBen()
    await user.click(button('Add shift on Sat 21'))

    await user.click(dayPanel().getByRole('button', { name: /^Add Early/ }))

    expect(dayPanel().getByRole('button', { name: /^Add Early/ })).toBeDisabled()
    expect(dayPanel().getByText('56h')).toBeInTheDocument()
    expect(dayPanel().getByText('Ben is scheduled for 56h, 16h over the 40h target.')).toBeInTheDocument()
    expect(day('Sat 21').getByText(/unsaved/)).toBeInTheDocument()
    expect(screen.getByText(/1 unsaved change/)).toBeInTheDocument()
  })

  it('warns when two shifts on a day overlap', async () => {
    const { user } = await editBen()
    await user.click(button('Edit Wed 18 Early shift'))

    await user.click(dayPanel().getByRole('button', { name: /^Add Mid/ }))

    expect(dayPanel().getByText('Early and Mid overlap from 09:00 to 13:00.')).toBeInTheDocument()
  })

  it('saves what changed and returns to the schedule', async () => {
    const { api, user } = await editBen()
    await user.click(button('Add shift on Sat 21'))
    await user.click(dayPanel().getByRole('button', { name: /^Add Early/ }))

    await user.click(save())

    expect(await screen.findByRole('heading', { level: 1, name: 'Schedule' })).toBeInTheDocument()
    expect(api.saves()).toEqual([
      {
        warehouseId: '1',
        week: '2026-11-16',
        body: {
          create: [{ userId: 's-ben', preset: 'early', startsAt: reno('2026-11-21', '05:00'), endsAt: reno('2026-11-21', '13:00') }],
          update: [],
          delete: [],
        },
      },
    ])
  })

  it('removes a shift', async () => {
    const { api, user } = await editBen()
    await user.click(button('Edit Wed 18 Late shift'))

    await user.click(dayPanel().getByRole('button', { name: 'Remove Late shift' }))
    await user.click(save())

    const late = renoWeek.shifts.find((s) => s.userId === 's-ben' && s.startsAt === reno('2026-11-18', '13:00'))!
    await screen.findByRole('heading', { level: 1, name: 'Schedule' })
    expect(api.saves()[0].body).toMatchObject({ delete: [late.id] })
  })

  it('adjusts hours with a reason, showing the log entry that will be written', async () => {
    const { api, user } = await editBen()
    await user.click(button('Edit Wed 18 Early shift'))
    await user.click(shiftItem(/^Early/).getByRole('button', { name: 'Adjust hours' }))

    await user.selectOptions(shiftItem(/^Early/).getByLabelText(/^start/i), '06:00')
    await user.selectOptions(shiftItem(/^Early/).getByLabelText(/^end/i), '14:00')

    expect(shiftItem(/^Early, adjusted/).getByText('Enter a reason.')).toBeInTheDocument()
    expect(save()).toBeDisabled()

    await user.type(shiftItem(/^Early/).getByLabelText(/^reason/i), 'Dock inspection')

    expect(shiftItem(/^Early/).getByText(/adjusted Early on Wed 18 from 05:00–13:00 to 06:00–14:00/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /longer than 12h/i })).not.toBeInTheDocument()
    await user.click(save())
    await screen.findByRole('heading', { level: 1, name: 'Schedule' })
    expect(api.saves()[0].body).toMatchObject({ update: [{ reason: 'Dock inspection', startsAt: reno('2026-11-18', '06:00') }] })
  })

  it('resets an adjusted shift to its preset', async () => {
    const { user } = await editBen()
    await user.click(button('Edit Wed 18 Early shift'))
    await user.click(shiftItem(/^Early/).getByRole('button', { name: 'Adjust hours' }))
    await user.selectOptions(shiftItem(/^Early/).getByLabelText(/^start/i), '06:00')

    await user.click(shiftItem(/^Early/).getByRole('button', { name: 'Reset to preset' }))

    expect(shiftItem(/^Early/).getByText('05:00–13:00 · 8h')).toBeInTheDocument()
    expect(screen.getByText(/No unsaved changes/)).toBeInTheDocument()
  })

  it('past 12 hours needs the override and a reason before it can be saved', async () => {
    const { api, user } = await editBen()
    await user.click(button('Edit Wed 18 Early shift'))
    await user.click(shiftItem(/^Early/).getByRole('button', { name: 'Adjust hours' }))
    await user.selectOptions(shiftItem(/^Early/).getByLabelText(/^end/i), '19:00')
    await user.type(shiftItem(/^Early/).getByLabelText(/^reason/i), 'Late truck')

    expect(save()).toBeDisabled()
    await user.click(shiftItem(/^Early/).getByRole('checkbox', { name: /longer than 12h/i }))
    await user.click(save())

    await screen.findByRole('heading', { level: 1, name: 'Schedule' })
    expect(api.saves()[0].body).toMatchObject({ update: [{ reason: 'Late truck', allowLongShift: true }] })
  })

  it('copies a day to picked days', async () => {
    const { user } = await editBen()
    await user.click(button('Edit Wed 18 Early shift'))

    await user.click(dayPanel().getByRole('checkbox', { name: 'Sat' }))
    await user.click(dayPanel().getByRole('button', { name: 'Copy to picked days' }))

    expect(day('Sat 21').getByText('Early + Late · overtime · unsaved')).toBeInTheDocument()
  })

  it('on a sick day, only offers to remove the shift', async () => {
    const { user } = await open('/schedule?employee=s-kenji')
    await user.click(button("Edit Kenji's schedule"))

    await user.click(button('Edit Tue 17 Mid shift'))

    expect(dayPanel().getByRole('button', { name: 'Remove Mid shift' })).toBeEnabled()
    expect(dayPanel().queryByRole('button', { name: 'Adjust hours' })).not.toBeInTheDocument()
    expect(dayPanel().queryByRole('button', { name: /^Add / })).not.toBeInTheDocument()
  })

  it('on a vacation day, offers no shift to add', async () => {
    const { user } = await open('/schedule?employee=s-sofia')
    await user.click(button("Edit Sofia's schedule"))

    expect(day('Wed 18').queryByRole('button', { name: /add shift/i })).not.toBeInTheDocument()
  })

  it('discards everything on Cancel', async () => {
    const { api, user } = await editBen()
    await user.click(button('Add shift on Sat 21'))
    await user.click(dayPanel().getByRole('button', { name: /^Add Early/ }))

    await user.click(button('Cancel'))

    expect(day('Sat 21').getByText('Not scheduled')).toBeInTheDocument()
    expect(api.saves()).toEqual([])
  })

  it("given the save is refused, keeps the edits and shows the server's message", async () => {
    const { api, user } = await editBen()
    api.failNextSave(400, 'Ben Carter is on vacation on Sat 21')
    await user.click(button('Add shift on Sat 21'))
    await user.click(dayPanel().getByRole('button', { name: /^Add Early/ }))

    await user.click(save())

    expect(await screen.findByRole('alert')).toHaveTextContent('Ben Carter is on vacation on Sat 21')
    expect(screen.getByRole('heading', { level: 1, name: "Edit Ben's schedule" })).toBeInTheDocument()
    expect(day('Sat 21').getByText(/unsaved/)).toBeInTheDocument()
  })
})

describe('editing the team', () => {
  const people = () =>
    shiftPanel()
      .getAllByRole('listitem')
      .map((item) => within(item).getByRole('heading').textContent)

  it('lists who is on the chosen shift', async () => {
    const { user } = await editTeam()

    await user.click(button('Edit Wed 18 Mid shift'))

    expect(shiftPanel().getByRole('heading', { level: 2, name: 'Wed 18 · Mid shift' })).toBeInTheDocument()
    expect(people()).toEqual(['Jamal Brooks', 'Kenji Tanaka'])
  })

  it('removes someone from a shift', async () => {
    const { user } = await editTeam()
    await user.click(button('Edit Wed 18 Mid shift'))

    await user.click(button('Remove Jamal Brooks from Wed 18 Mid'))

    expect(people()).toEqual(['Kenji Tanaka'])
    expect(screen.getByText(/1 unsaved change/)).toBeInTheDocument()
  })

  it('adds someone, marked new, warning if it takes them over 40 hours', async () => {
    const { user } = await editTeam()
    await user.click(button('Edit Wed 18 Mid shift'))

    await user.selectOptions(shiftPanel().getByLabelText('Add person'), 'Alina Petrov')
    await user.click(shiftPanel().getByRole('button', { name: 'Add' }))

    expect(people()).toEqual(['Alina Petrov', 'Jamal Brooks', 'Kenji Tanaka'])
    expect(shiftPanel().getByText('New')).toBeInTheDocument()
    expect(shiftPanel().getByText('Alina Petrov would be at 44h this week, 4h over the 40h target.')).toBeInTheDocument()
  })

  it('offers people already working that day, but not those with time off or already on the shift', async () => {
    const { user } = await editTeam()
    await user.click(button('Edit Wed 18 Mid shift'))

    const options = within(shiftPanel().getByLabelText('Add person'))
      .getAllByRole('option')
      .map((o) => o.textContent)

    expect(options).toEqual(['Choose a person', 'Ben Carter', 'Alina Petrov'])
    expect(shiftPanel().getByText(/Sofia Marin is on vacation/)).toBeInTheDocument()
  })

  it('marks someone who called in, who can only be removed', async () => {
    const { user } = await editTeam()
    await user.click(button('Edit Tue 17 Mid shift'))

    const kenji = within(shiftPanel().getByRole('listitem', { name: /Kenji/ }))
    expect(kenji.getByText('Called in')).toBeInTheDocument()
    expect(kenji.queryByRole('button', { name: /adjust/i })).not.toBeInTheDocument()
    expect(kenji.getByRole('button', { name: /remove/i })).toBeEnabled()
  })

  it("adjusts one person's hours from the shift", async () => {
    const { api, user } = await editTeam()
    await user.click(button('Edit Wed 18 Mid shift'))
    const jamal = () => within(shiftPanel().getByRole('listitem', { name: /Jamal/ }))

    await user.click(jamal().getByRole('button', { name: 'Adjust hours' }))
    await user.selectOptions(jamal().getByLabelText(/^start/i), '10:00')
    await user.type(jamal().getByLabelText(/^reason/i), 'Delivery window')
    await user.click(save())

    await screen.findByRole('heading', { level: 1, name: 'Schedule' })
    expect(api.saves()[0].body).toMatchObject({ update: [{ reason: 'Delivery window', startsAt: reno('2026-11-18', '10:00') }] })
  })

  it('can start a preset nobody has that day', async () => {
    const { user } = await editTeam()
    await user.click(button('Add shift on Sat 21'))

    await user.click(button(/^Mid 09:00/))

    expect(shiftPanel().getByRole('heading', { level: 2, name: 'Sat 21 · Mid shift' })).toBeInTheDocument()
    expect(within(shiftPanel().getByLabelText('Add person')).getByRole('option', { name: 'Ben Carter' })).toBeInTheDocument()
  })

  it('copies the shift to other days, with the source day and past days locked', async () => {
    const { user } = await editTeam()
    await user.click(button('Edit Wed 18 Mid shift'))
    expect(shiftPanel().getByRole('checkbox', { name: 'Wed' })).toBeDisabled()
    expect(shiftPanel().getByRole('checkbox', { name: 'Mon' })).toBeDisabled()

    await user.click(shiftPanel().getByRole('checkbox', { name: 'Sun' }))
    await user.click(shiftPanel().getByRole('button', { name: 'Copy shift' }))

    expect(day('Sun 22').getByText('Jamal')).toBeInTheDocument()
    expect(day('Sun 22').getByText('Kenji')).toBeInTheDocument()
  })
})
