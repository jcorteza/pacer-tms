import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serveSchedule } from '../test/api.ts'
import { warehouseManagerSession } from '../test/fixtures.ts'
import { serveTeam } from '../test/api.ts'
import { goBack, renderApp } from '../test/render.tsx'
import { emptyWeek, NOW, reno, renoShift, renoWarehouse, renoWeek } from '../test/schedule-fixtures.ts'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW) // Tue 17 Nov
})
afterEach(() => vi.useRealTimers())

/** Next week, empty, which copying can reach into; and a past week with one shift, for reviewing. */
const nextWeek = emptyWeek(renoWarehouse, '2026-11-23')
const pastWeek = {
  ...emptyWeek(renoWarehouse, '2026-11-09'),
  shifts: [{ id: 800, userId: 's-ben', preset: 'early' as const, ...renoShift('2026-11-11', '05:00', '13:00') }],
}

async function open(route = '/schedule') {
  const api = serveSchedule({ weeks: [renoWeek, nextWeek, pastWeek] })
  const user = userEvent.setup()
  renderApp(route, { session: warehouseManagerSession })
  await screen.findByRole('region', { name: 'Weekly calendar' })
  return { api, user }
}

async function editBen() {
  const context = await open('/schedule?employee=s-ben')
  await context.user.click(screen.getByRole('button', { name: 'Edit week' }))
  return context
}

async function editTeam() {
  const context = await open()
  await context.user.click(screen.getByRole('button', { name: 'Edit week' }))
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
const panelDays = async (panel: ReturnType<typeof dayPanel>) =>
  within(await panel.findByRole('group', { name: 'Copy to other days' }))
    .getAllByRole('checkbox')
    .map((box) => box.closest('label')?.textContent?.trim())
const days = (from: number) => ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed'].map((name, i) => `${name} ${from + i}`)

describe('getting into edit mode', () => {
  it('opens the team editor, hiding the week arrows', async () => {
    const { user } = await open()

    await user.click(button('Edit week'))

    expect(screen.getByRole('heading', { level: 1, name: 'Edit schedule' })).toBeInTheDocument()
    expect(calendar().getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(calendar().getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
    expect(save()).toBeDisabled()
    expect(calendar().getByText('Unsaved change')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next week' })).not.toBeInTheDocument()
  })

  it('names the employee being edited', async () => {
    await editBen()

    expect(screen.getByRole('heading', { level: 1, name: "Edit Ben's schedule" })).toBeInTheDocument()
  })

  it('puts the week stepper and Edit week in the calendar', async () => {
    await open()

    expect(calendar().getByRole('button', { name: 'Previous week' })).toBeInTheDocument()
    expect(calendar().getByRole('button', { name: 'Next week' })).toBeInTheDocument()
    expect(calendar().getByRole('button', { name: 'Edit week' })).toBeInTheDocument()
  })
})

describe('reviewing past shifts', () => {
  async function reviewBen() {
    const context = await open('/schedule?week=2026-11-09&employee=s-ben')
    await context.user.click(button('Review week'))
    return context
  }

  it('offers Review week, not Edit week, for a week that is entirely past', async () => {
    const { user } = await open('/schedule?week=2026-11-09')
    expect(screen.queryByRole('button', { name: 'Edit week' })).not.toBeInTheDocument()

    await user.click(button('Review week'))

    expect(screen.getByRole('heading', { level: 1, name: 'Review schedule' })).toBeInTheDocument()
  })

  it('opens a past shift to look at and copy, with no way to change it', async () => {
    const { user } = await reviewBen()

    await user.click(button('View Wed 11 Early shift'))

    expect(shiftItem(/^Early/).getByText('05:00–13:00 · 8h')).toBeInTheDocument()
    expect(dayPanel().queryByRole('button', { name: /adjust|remove|^add /i })).not.toBeInTheDocument()
  })

  it('copies a shift from a past week forward', async () => {
    const { api, user } = await reviewBen()
    await user.click(button('View Wed 11 Early shift'))

    await user.click(await dayPanel().findByRole('checkbox', { name: 'Mon 23' }))
    await user.click(dayPanel().getByRole('button', { name: 'Copy to picked days' }))
    await user.click(save())

    await screen.findByRole('heading', { level: 1, name: 'Schedule' })
    expect(api.saves()[0].body).toMatchObject({
      create: [{ userId: 's-ben', preset: 'early', startsAt: reno('2026-11-23', '05:00') }],
      update: [],
      delete: [],
    })
  })

  it('also lets a past day of this week be viewed and copied', async () => {
    const { user } = await editBen()
    await user.click(button('View Mon 16 Early shift'))
    expect(dayPanel().queryByRole('button', { name: /adjust|remove|^add /i })).not.toBeInTheDocument()

    await user.click(await dayPanel().findByRole('checkbox', { name: 'Sat 21' }))
    await user.click(dayPanel().getByRole('button', { name: 'Copy to picked days' }))

    expect(day('Sat 21').getByText('Early · overtime')).toBeInTheDocument()
    expect(day('Sat 21').getByText('unsaved')).toBeInTheDocument()
  })
})

describe('the days a copy can go to', () => {
  it('given today or later, are the 7 days after the source', async () => {
    const { user } = await editBen()

    await user.click(button('Edit Wed 18 Early shift'))

    expect(await panelDays(dayPanel())).toEqual(days(19))
  })

  it('given a past day, are today and the six days after it', async () => {
    const { user } = await editBen()

    await user.click(button('View Mon 16 Early shift'))

    expect(await panelDays(dayPanel())).toEqual(['Tue 17', 'Wed 18', 'Thu 19', 'Fri 20', 'Sat 21', 'Sun 22', 'Mon 23'])
  })

  it('are the same for the team', async () => {
    const { user } = await editTeam()

    await user.click(button('Edit Wed 18 Mid shift'))

    expect(await panelDays(shiftPanel())).toEqual(days(19))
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
    expect(day('Sat 21').getByText('unsaved')).toBeInTheDocument()
    expect(save()).toBeEnabled()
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

  it('leaves a removed shift on the calendar, struck through, without counting its hours', async () => {
    const { user } = await editBen()
    await user.click(button('Edit Wed 18 Late shift'))

    await user.click(dayPanel().getByRole('button', { name: 'Remove Late shift' }))

    expect(day('Wed 18').getByText('13:00–21:00').tagName).toBe('S')
    expect(day('Wed 18').getByText('removed, unsaved')).toBeInTheDocument()
    expect(dayPanel().getByText('40h')).toBeInTheDocument()
  })

  it('can undo removing a shift', async () => {
    const { user } = await editBen()
    await user.click(button('Edit Wed 18 Late shift'))
    await user.click(dayPanel().getByRole('button', { name: 'Remove Late shift' }))

    await user.click(dayPanel().getByRole('button', { name: 'Undo removing Late shift' }))

    expect(shiftItem(/^Late/).getByText('13:00–21:00 · 8h')).toBeInTheDocument()
    expect(save()).toBeDisabled()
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
    expect(save()).toBeDisabled()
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

    await user.click(await dayPanel().findByRole('checkbox', { name: 'Sat 21' }))
    await user.click(dayPanel().getByRole('button', { name: 'Copy to picked days' }))

    expect(day('Sat 21').getByText('Early + Late · overtime')).toBeInTheDocument()
    expect(day('Sat 21').getAllByText('unsaved')).toHaveLength(2)
    expect(screen.getByText('Copied Wed 18 to Sat 21.')).toBeInTheDocument()
  })

  it("copies into next week without counting it in this week's hours", async () => {
    const { api, user } = await editBen()
    await user.click(button('Edit Wed 18 Early shift'))

    await user.click(await dayPanel().findByRole('checkbox', { name: 'Mon 23' }))
    await user.click(dayPanel().getByRole('button', { name: 'Copy to picked days' }))

    expect(dayPanel().getByText('48h')).toBeInTheDocument()
    await user.click(save())
    await screen.findByRole('heading', { level: 1, name: 'Schedule' })
    expect(api.saves()[0].week).toBe('2026-11-16')
    expect(api.saves()[0].body).toMatchObject({ create: [{ startsAt: reno('2026-11-23', '05:00') }, { startsAt: reno('2026-11-23', '13:00') }] })
  })

  it('on a sick day, only offers to remove the shift', async () => {
    const { user } = await open('/schedule?employee=s-kenji')
    await user.click(button('Edit week'))

    await user.click(button('Edit Tue 17 Mid shift'))

    expect(dayPanel().getByRole('button', { name: 'Remove Mid shift' })).toBeEnabled()
    expect(dayPanel().queryByRole('button', { name: 'Adjust hours' })).not.toBeInTheDocument()
    expect(dayPanel().queryByRole('button', { name: /^Add / })).not.toBeInTheDocument()
  })

  it('on a vacation day, offers no shift to add', async () => {
    const { user } = await open('/schedule?employee=s-sofia')
    await user.click(button('Edit week'))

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
    expect(day('Sat 21').getByText('unsaved')).toBeInTheDocument()
  })
})

describe('a save refused for several reasons', () => {
  it('lists each one and says nothing was saved', async () => {
    const { api, user } = await editBen()
    api.failNextSave(400, ['Ben Carter, Early on Sat 21: on vacation.', 'Shift 9: not a shift at this warehouse.'])
    await user.click(button('Add shift on Sat 21'))
    await user.click(dayPanel().getByRole('button', { name: /^Add Early/ }))

    await user.click(save())

    const alert = within(await screen.findByRole('alert'))
    expect(alert.getByText('Nothing was saved.')).toBeInTheDocument()
    expect(alert.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Ben Carter, Early on Sat 21: on vacation.',
      'Shift 9: not a shift at this warehouse.',
    ])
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

    expect(people()).toEqual(['Kenji Tanaka', 'Jamal Brooks']) // removed ones are listed last
    expect(save()).toBeEnabled()
  })

  it('keeps someone removed in the list, not counted, and can undo it', async () => {
    const { user } = await editTeam()
    await user.click(button('Edit Wed 18 Mid shift'))
    await user.click(button('Remove Jamal Brooks from Wed 18 Mid'))
    const jamal = () => within(shiftPanel().getByRole('listitem', { name: /Jamal/ }))
    expect(jamal().getByText('Removed')).toBeInTheDocument()
    expect(shiftPanel().getByText('People on this shift (1)')).toBeInTheDocument()

    await user.click(button('Undo removing Jamal Brooks from Wed 18 Mid'))

    expect(shiftPanel().getByText('People on this shift (2)')).toBeInTheDocument()
    expect(jamal().queryByText('Removed')).not.toBeInTheDocument()
    expect(save()).toBeDisabled()
  })

  it('leaves someone removed on the calendar, struck through, until it is saved', async () => {
    const { user } = await editTeam()
    await user.click(button('Edit Wed 18 Mid shift'))

    await user.click(button('Remove Jamal Brooks from Wed 18 Mid'))

    const block = within(day('Wed 18').getByRole('group', { name: /^Mid/ }))
    expect(block.getByText('Jamal').tagName).toBe('S')
    expect(block.getByText('removed, unsaved')).toBeInTheDocument()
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

  it('opens a preset nobody is on through its open slot', async () => {
    const { user } = await editTeam()

    await user.click(button('Edit Tue 17 Late shift'))

    expect(shiftPanel().getByRole('heading', { level: 2, name: 'Tue 17 · Late shift' })).toBeInTheDocument()
  })

  it('copies the shift to other days', async () => {
    const { user } = await editTeam()
    await user.click(button('Edit Wed 18 Mid shift'))

    await user.click(await shiftPanel().findByRole('checkbox', { name: 'Sun 22' }))
    await user.click(shiftPanel().getByRole('button', { name: 'Copy shift' }))

    expect(day('Sun 22').getByText('Jamal')).toBeInTheDocument()
    expect(day('Sun 22').getByText('Kenji')).toBeInTheDocument()
    const note = screen.getByText('Copied Wed 18 Mid shift to Sun 22.').closest('[role="status"]')
    expect(note).toBeInTheDocument()

    // Everyone on the shift now has it on Sun 22, so copying there again does nothing.
    await user.click(shiftPanel().getByRole('checkbox', { name: 'Sun 22' }))
    await user.click(shiftPanel().getByRole('button', { name: 'Copy shift' }))

    expect(screen.getByText('No shifts were copied.')).toBeInTheDocument()
  })
})

describe('leaving with unsaved changes', () => {
  async function changedBen() {
    const context = await editBen()
    await context.user.click(button('Add shift on Sat 21'))
    await context.user.click(dayPanel().getByRole('button', { name: /^Add Early/ }))
    serveTeam([])
    return context
  }
  const prompt = () => screen.getByRole('dialog', { name: 'Discard unsaved changes?' })
  const teamLink = () => screen.getByRole('link', { name: 'Team' })

  it('asks before following the nav, and Keep editing stays with the changes', async () => {
    const { user } = await changedBen()
    await user.click(teamLink())

    await user.click(within(prompt()).getByRole('button', { name: 'Keep editing' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(save()).toBeEnabled()
  })

  it('goes where it was headed on Discard', async () => {
    const { user } = await changedBen()
    await user.click(teamLink())

    await user.click(within(prompt()).getByRole('button', { name: 'Discard' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Team' })).toBeInTheDocument()
  })

  it('asks on Back too', async () => {
    await changedBen()

    await goBack()

    expect(prompt()).toBeInTheDocument()
  })

  it('goes straight there when nothing has changed', async () => {
    const { user } = await editBen()
    serveTeam([])

    await user.click(teamLink())

    expect(await screen.findByRole('heading', { level: 1, name: 'Team' })).toBeInTheDocument()
  })

  it('does not ask on Cancel, which already says to discard', async () => {
    const { user } = await changedBen()

    await user.click(button('Cancel'))

    expect(screen.getByRole('heading', { level: 1, name: 'Schedule' })).toBeInTheDocument()
  })

  it("has the browser warn on refresh or close only while there are changes", async () => {
    const leaving = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    const { user } = await editBen()
    expect(leaving()).toBe(false)

    await user.click(button('Add shift on Sat 21'))
    await user.click(dayPanel().getByRole('button', { name: /^Add Early/ }))

    expect(leaving()).toBe(true)
  })
})

describe('copy last week', () => {
  const week30 = emptyWeek(renoWarehouse, '2026-11-30')
  const on = (id: number, userId: string, date: string, preset: 'early' | 'mid' | 'late', from: string, to: string) => ({
    id,
    userId,
    preset,
    ...renoShift(date, from, to),
  })
  /** Next week partly filled: three days that differ from this week, and time off for Jamal on Monday. */
  const partlyFilled = {
    ...nextWeek,
    shifts: [
      on(950, 's-ben', '2026-11-24', 'late', '13:00', '21:00'),
      { ...on(951, 's-kenji', '2026-11-25', 'mid', '08:00', '16:00'), adjustReason: 'Cycle count on the dock' },
      on(952, 's-alina', '2026-11-29', 'early', '05:00', '13:00'),
    ],
    timeOff: [{ userId: 's-jamal', type: 'vacation' as const, startDate: '2026-11-23', endDate: '2026-11-23' }],
  }

  async function openNextWeek({ route = '/schedule?week=2026-11-23', weeks = [renoWeek, nextWeek, week30] } = {}) {
    const api = serveSchedule({ weeks })
    const user = userEvent.setup()
    renderApp(route, { session: warehouseManagerSession })
    await screen.findByRole('region', { name: 'Weekly calendar' })
    return { api, user }
  }
  async function copy(options?: Parameters<typeof openNextWeek>[0]) {
    const context = await openNextWeek(options)
    await context.user.click(calendar().getByRole('button', { name: 'Copy last week' }))
    await screen.findByText(/copied shifts from|nothing to copy|no shifts were copied/i)
    return context
  }
  const review = () => within(screen.getByRole('region', { name: 'Review overwrites' }))
  const card = (name: string) => within(review().getByRole('group', { name }))
  const copyPartly = () => copy({ weeks: [renoWeek, partlyFilled, week30] })

  it('opens edit mode with the copies unsaved, naming the weeks', async () => {
    const { api } = await copy()

    expect(screen.getByRole('heading', { level: 1, name: 'Edit schedule' })).toBeInTheDocument()
    expect(screen.getByText('Copied shifts from 16–22 Nov 2026 to 23–29 Nov 2026.')).toBeInTheDocument()
    expect(day('Mon 23').getByText('Ben')).toBeInTheDocument()
    expect(api.saves()).toEqual([])
  })

  it('partway through a week with something to copy, names the days from today', async () => {
    const lastWeek = { ...emptyWeek(renoWarehouse, '2026-11-09'), shifts: [on(960, 's-ben', '2026-11-11', 'early', '05:00', '13:00')] }

    await copy({ route: '/schedule', weeks: [emptyWeek(), nextWeek, lastWeek] })

    expect(screen.getByText('Copied shifts from 10–15 Nov 2026 to 17–22 Nov 2026.')).toBeInTheDocument()
  })

  it('saves only when Save changes is pressed, and Cancel discards', async () => {
    const { api, user } = await copy()

    await user.click(button('Cancel'))

    expect(screen.getByText(/Not scheduled/)).toBeInTheDocument()
    expect(api.saves()).toEqual([])
  })

  it('lists every day that would be overwritten, with what is there and what would replace it', async () => {
    await copyPartly()

    expect(review().getByText(/0 of 3 reviewed/)).toBeInTheDocument()
    expect(card('Ben Carter, Tue 24').getByText('Late 13:00–21:00')).toBeInTheDocument()
    expect(card('Ben Carter, Tue 24').getByText('Early 05:00–13:00')).toBeInTheDocument()
    expect(card('Alina Petrov, Sun 29').getByText('Not scheduled')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('3 overwrites to review before saving.')
  })

  it('shows the logged reason of an adjusted shift and warns it will be removed', async () => {
    await copyPartly()

    const kenji = card('Kenji Tanaka, Wed 25')
    expect(kenji.getByText('Mid, adjusted 08:00–16:00')).toBeInTheDocument()
    expect(kenji.getByText('Reason logged: Cycle count on the dock')).toBeInTheDocument()
    expect(kenji.getByText('Accepting removes the adjusted hours. The removal is added to the audit log.')).toBeInTheDocument()
  })

  it('blocks Save until each one is decided, and lets a decision be undone', async () => {
    const { user } = await copyPartly()
    expect(save()).toBeDisabled()

    await user.click(card('Ben Carter, Tue 24').getByRole('button', { name: 'Keep current' }))
    await user.click(card('Alina Petrov, Sun 29').getByRole('button', { name: 'Accept overwrite' }))
    await user.click(card('Kenji Tanaka, Wed 25').getByRole('button', { name: 'Accept overwrite' }))

    expect(review().getByText('All 3 reviewed')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(save()).toBeEnabled()

    await user.click(card('Ben Carter, Tue 24').getByRole('button', { name: 'Undo' }))

    expect(review().getByText(/2 of 3 reviewed/)).toBeInTheDocument()
    expect(save()).toBeDisabled()
  })

  it('says how each one was decided', async () => {
    const { user } = await copyPartly()

    await user.click(card('Ben Carter, Tue 24').getByRole('button', { name: 'Keep current' }))
    await user.click(card('Kenji Tanaka, Wed 25').getByRole('button', { name: 'Accept overwrite' }))
    await user.click(card('Alina Petrov, Sun 29').getByRole('button', { name: 'Accept overwrite' }))

    expect(card('Ben Carter, Tue 24').getByText('Kept Late 13:00–21:00')).toBeInTheDocument()
    expect(card('Kenji Tanaka, Wed 25').getByText('Overwritten with Mid, adjusted 07:00–12:00')).toBeInTheDocument()
    expect(card('Alina Petrov, Sun 29').getByText('Removed Early 05:00–13:00')).toBeInTheDocument()
  })

  it('once none are left, can undo them all', async () => {
    const { user } = await copyPartly()
    await user.click(card('Ben Carter, Tue 24').getByRole('button', { name: 'Keep current' }))
    await user.click(review().getByRole('button', { name: 'Accept all 2 overwrites' }))

    await user.click(review().getByRole('button', { name: 'Undo overwrites' }))

    expect(review().getByText('0 of 3 reviewed')).toBeInTheDocument()
    expect(save()).toBeDisabled()
  })

  describe('from a shift', () => {
    const onShift = () => within(screen.getByRole('region', { name: 'Edit shift' }))
    const inShift = (name: string) => within(onShift().getByRole('group', { name }))
    const ben = () => onShift().queryByRole('listitem', { name: /Ben Carter/ })

    it('swaps the list for the shift, with a way back by the bar or by closing', async () => {
      const { user } = await copyPartly()

      await user.click(button('Edit Tue 24 Early shift'))
      expect(screen.queryByRole('region', { name: 'Review overwrites' })).not.toBeInTheDocument()
      await user.click(onShift().getByRole('button', { name: 'Review overwrites · 3 left' }))
      expect(review().getByText('0 of 3 reviewed')).toBeInTheDocument()

      await user.click(button('Edit Tue 24 Early shift'))
      await user.click(onShift().getByRole('button', { name: 'Close' }))
      expect(review().getByText('0 of 3 reviewed')).toBeInTheDocument()
    })

    it('marks the person instead of offering Remove until it is decided', async () => {
      const { user } = await copyPartly()

      await user.click(button('Edit Tue 24 Early shift'))

      expect(within(ben()!).getByText('Overwrite above')).toBeInTheDocument()
      expect(within(ben()!).queryByRole('button', { name: /remove/i })).not.toBeInTheDocument()
    })

    it('accepting from the shift being replaced takes the person off it', async () => {
      const { user } = await copyPartly()
      await user.click(button('Edit Tue 24 Late shift'))

      await user.click(inShift('Ben Carter, Tue 24').getByRole('button', { name: 'Accept overwrite' }))

      expect(inShift('Ben Carter, Tue 24').getByText('Overwritten with Early 05:00–13:00')).toBeInTheDocument()
      expect(ben()).not.toBeInTheDocument()
      expect(onShift().getByRole('button', { name: 'Review overwrites · 2 left' })).toBeInTheDocument()
    })

    it('keeping from the current shift leaves the person on it, removable', async () => {
      const { user } = await copyPartly()
      await user.click(button('Edit Tue 24 Late shift'))

      await user.click(inShift('Ben Carter, Tue 24').getByRole('button', { name: 'Keep current' }))

      expect(inShift('Ben Carter, Tue 24').getByText('Kept Late 13:00–21:00')).toBeInTheDocument()
      expect(within(ben()!).getByRole('button', { name: /remove/i })).toBeInTheDocument()
    })

    it("shows it in an employee's day too", async () => {
      const { user } = await copy({ route: '/schedule?week=2026-11-23&employee=s-ben', weeks: [renoWeek, partlyFilled, week30] })

      await user.click(button('Edit Tue 24 Early shift'))

      expect(dayPanel().getByRole('group', { name: 'Ben Carter, Tue 24' })).toBeInTheDocument()
      expect(dayPanel().getByText('Overwrite above')).toBeInTheDocument()
      expect(dayPanel().getByRole('button', { name: 'Review overwrites · 1 left' })).toBeInTheDocument()
    })
  })

  it('can accept them all at once', async () => {
    const { api, user } = await copyPartly()

    await user.click(review().getByRole('button', { name: 'Accept all 3 overwrites' }))
    await user.click(save())

    await screen.findByRole('heading', { level: 1, name: 'Schedule' })
    expect((api.saves()[0].body as { delete: number[] }).delete.sort()).toEqual([950, 951, 952])
  })

  const timeOffNote = () => screen.getByText('Time off days were not copied:').closest('[role="status"]') as HTMLElement
  const skippedDays = () =>
    within(timeOffNote())
      .getAllByRole('listitem')
      .map((item) => item.textContent)
  /** This week's shifts again, a week later. */
  const sameAsThisWeek = renoWeek.shifts.map((shift) => ({
    ...shift,
    id: shift.id + 1000,
    startsAt: new Date(Date.parse(shift.startsAt) + 7 * 86_400_000).toISOString(),
    endsAt: new Date(Date.parse(shift.endsAt) + 7 * 86_400_000).toISOString(),
  }))
  const jamalOff = { userId: 's-jamal', type: 'vacation' as const, startDate: '2026-11-23', endDate: '2026-11-23' }

  it('says which time off days were not copied as soon as it copies, as information', async () => {
    await copyPartly()

    expect(skippedDays()).toEqual(['Jamal Brooks, Mon 23'])
  })

  it('given the week already matches last week, says nothing was copied', async () => {
    await copy({ weeks: [renoWeek, { ...nextWeek, shifts: sameAsThisWeek }, week30] })

    expect(screen.getByText('No shifts were copied. This week already matches last week.')).toBeInTheDocument()
    expect(save()).toBeDisabled()
  })

  it('given every overwrite is kept and nothing else was copied, says there are no changes to save', async () => {
    const extra = on(970, 's-ben', '2026-11-24', 'late', '13:00', '21:00')
    const { user } = await copy({ weeks: [renoWeek, { ...nextWeek, shifts: [...sameAsThisWeek, extra] }, week30] })

    await user.click(card('Ben Carter, Tue 24').getByRole('button', { name: 'Keep current' }))

    const note = screen.getByText('No changes to save. The schedule matches what was already there.')
    expect(note.closest('[role="status"]')).toBeInTheDocument()
    expect(screen.queryByText(/copied shifts from/i)).not.toBeInTheDocument()
    expect(save()).toBeDisabled()

    await user.click(card('Ben Carter, Tue 24').getByRole('button', { name: 'Undo' }))
    expect(screen.getByText(/copied shifts from/i)).toBeInTheDocument()
  })

  it('given only time off stands between the weeks, says nothing was copied and why', async () => {
    const shifts = sameAsThisWeek.filter((s) => !(s.userId === 's-jamal' && s.startsAt === reno('2026-11-23', '09:00')))

    await copy({ weeks: [renoWeek, { ...nextWeek, shifts, timeOff: [jamalOff] }, week30] })

    const note = screen.getByText('No shifts were copied. Time off days:').closest('[role="status"]') as HTMLElement
    expect(within(note).getByRole('listitem')).toHaveTextContent('Jamal Brooks, Mon 23')
    expect(screen.queryByText('No shifts were copied.')).not.toBeInTheDocument()
  })

  it('on one employee, copies only their week', async () => {
    await copy({ route: '/schedule?week=2026-11-23&employee=s-ben', weeks: [renoWeek, partlyFilled, week30] })

    expect(screen.getByRole('heading', { level: 1, name: "Edit Ben's schedule" })).toBeInTheDocument()
    expect(review().getByText(/0 of 1 reviewed/)).toBeInTheDocument()
  })

  it('says when there is nothing to copy', async () => {
    await copy({ weeks: [emptyWeek(), nextWeek, week30] })

    expect(screen.getByText('Nothing to copy from last week.')).toBeInTheDocument()
    expect(save()).toBeDisabled()
  })

  it('is not offered on a past week, which cannot change', async () => {
    await open('/schedule?week=2026-11-09')

    expect(screen.queryByRole('button', { name: 'Copy last week' })).not.toBeInTheDocument()
  })
})
