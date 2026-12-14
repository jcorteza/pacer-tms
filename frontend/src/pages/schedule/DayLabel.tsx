import { Icon } from '../../components/Icon.tsx'
import type { dayHeadcount } from './availability.ts'

type Props = { headcount: ReturnType<typeof dayHeadcount>; unscheduled?: boolean }

/** "Covered", "2 short" (open slots) or "1 over", with an icon so colour isn't the only cue. */
export function DayLabel({ headcount: { state, openCount, count, need }, unscheduled }: Props) {
  const short = state === 'short'
  const label = short ? `${openCount} short` : state === 'over' ? `${count - need} over` : 'Covered'
  const tone = unscheduled ? 'pill-empty' : short ? 'pill-warning' : 'pill-status'

  return (
    <span className={`pill ${tone}`}>
      <Icon name={short ? 'alert' : 'checkcircle'} size={16} />
      <span className="num">{label}</span>
    </span>
  )
}
