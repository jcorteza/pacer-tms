import type { CSSProperties, ReactNode } from 'react'
import { dayName } from './dates.ts'
import { type Block, visibleHours } from './layout.ts'
import { PRESETS } from './presets.ts'

export type CalendarDay<T extends Block> = {
  date: string
  header: ReactNode
  blocks: T[]
  /** What goes inside each block. */
  renderBlock: (block: T) => ReactNode
  /** Extra class for a block, e.g. for adjusted hours. */
  blockClass?: (block: T) => string
  /** Shown at the top of the column, e.g. a time off card. */
  note?: ReactNode
}

const pad = (hour: number) => `${String(hour % 24).padStart(2, '0')}:00`

/** Someone who called in: crossed out, and said aloud because a line through may not be. The reason isn't shown. */
export const CalledIn = ({ children }: { children: ReactNode }) => (
  <>
    <s>{children}</s>
    <span className="visually-hidden"> called in</span>
  </>
)

export const UnsavedLegend = () => (
  <span>
    <span aria-hidden="true" className="legend-swatch unsaved" />
    Unsaved change
  </span>
)

export const ReviewLegend = () => (
  <span>
    <span aria-hidden="true" className="legend-swatch review" />
    Overwrite to review
  </span>
)

/**
 * Seven day columns against an hour axis. Each hour has a fixed height on purpose, so that a block's
 * size matches how long it lasts; a narrow window scrolls the calendar sideways.
 */
type Props<T extends Block> = {
  days: CalendarDay<T>[]
  today: string
  legend?: ReactNode
  /** The week's controls, lined up over the days. */
  toolbar: ReactNode
}

export function WeekCalendar<T extends Block>({ days, today, legend, toolbar }: Props<T>) {
  const { from, to } = visibleHours(days.flatMap((day) => day.blocks))
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i)
  /** Distance down a column for a time given in minutes from midnight. */
  const offset = (minutes: number) => `calc(var(--hour) * ${minutes / 60 - from})`

  const blockStyle = (block: Block): CSSProperties => ({
    top: offset(block.startMinutes),
    height: `calc(var(--hour) * ${(block.endMinutes - block.startMinutes) / 60})`,
    left: `calc(${(block.lane / block.lanes) * 100}% + 2px)`,
    width: `calc(${100 / block.lanes}% - 4px)`,
  })

  return (
    <section className="card calendar-card" aria-label="Weekly calendar">
      <div className="calendar-bar calendar-toolbar">
        <div />
        <div>{toolbar}</div>
      </div>
      <div className="calendar-scroll">
        <div className="calendar" style={{ '--hours': to - from } as CSSProperties}>
          <div className="calendar-axis" aria-hidden="true">
            <div />
            <div className="calendar-body">
              {hours.map((hour) => (
                <span key={hour} className="calendar-hour" style={{ top: offset(hour * 60) }}>
                  {pad(hour)}
                </span>
              ))}
            </div>
          </div>
          {days.map((day) => (
            <div
              key={day.date}
              role="group"
              aria-label={dayName(day.date)}
              aria-current={day.date === today ? 'date' : undefined}
              data-past={day.date < today || undefined}
              className="calendar-day"
            >
              <div className="calendar-day-head">
                <span className="calendar-day-name">{dayName(day.date)}</span>
                {day.header}
              </div>
              <div className="calendar-body calendar-grid">
                {day.note}
                {day.blocks.map((block) => {
                  const times = `${block.start}–${block.end}`
                  const name = [block.label, times, block.endsNextDay && '+1'].filter(Boolean).join(' ')
                  return (
                    <div
                      key={`${block.preset} ${block.start} ${block.end}`}
                      role="group"
                      aria-label={name}
                      className={`shift-block ${day.blockClass?.(block) ?? `shift-${block.preset}`}`}
                      style={blockStyle(block)}
                    >
                      <div className="shift-title">
                        {block.label}
                        {block.endsNextDay && ' +1'}
                      </div>
                      {day.renderBlock(block)}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="calendar-bar">
        <div />
        <div className="calendar-legend">
        {PRESETS.map((preset) => (
          <span key={preset.id}>
            <span aria-hidden="true" className={`legend-swatch shift-${preset.id}`} />
            {preset.name} {preset.from}–{preset.to}
          </span>
        ))}
        {legend}
        <span className="caption">Crossed out = called in or removed</span>
        </div>
      </div>
    </section>
  )
}
