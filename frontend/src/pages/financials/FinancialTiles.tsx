import type { FinancialCounts } from '../../api/types.ts'
import { Icon } from '../../components/Icon.tsx'
import { TILES } from './labels.ts'

/** What the tiles are filtering by: one status, or overdue, or nothing. */
export type Focus = '' | 'blocked' | 'flagged' | 'disputed' | 'overdue'

type Props = { counts: FinancialCounts | null; chosen: Focus; onChoose: (focus: Focus) => void }

/** How many invoices need attention. Each is a button that lists only those; the chosen one clears it. */
export function FinancialTiles({ counts, chosen, onChoose }: Props) {
  return (
    <div className="tiles">
      {TILES.map(({ key, label, icon, pill }) => {
        const active = chosen === key
        return (
          <button
            key={key}
            type="button"
            className={active ? 'tile card active' : 'tile card'}
            aria-pressed={active}
            onClick={() => onChoose(active ? '' : key)}
          >
            <span className={`tile-icon ${pill}`}>
              <Icon name={icon} size={22} />
            </span>
            <span>
              <span className="caption tile-label">{label}</span>
              <span className="tile-count">{counts?.[key] ?? ''}</span>
            </span>
            {active && (
              <span className="tile-clear">
                Clear filter
                <Icon name="close" size={14} />
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
