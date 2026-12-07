import type { DocumentCounts, DocumentStatus } from '../../api/types.ts'
import { Icon } from '../../components/Icon.tsx'
import { DOCUMENT_STATUSES } from './labels.ts'

const TILES = ['requested', 'flagged', 'blocked'] as const

type Props = { counts: DocumentCounts | null; chosen: string; onChoose: (status: DocumentStatus | '') => void }

/** How many documents need attention. Each is a button that lists only those; the chosen one clears it. */
export function DocumentTiles({ counts, chosen, onChoose }: Props) {
  return (
    <div className="tiles">
      {TILES.map((status) => {
        const { label, icon, pill } = DOCUMENT_STATUSES[status]
        const active = chosen === status
        return (
          <button
            key={status}
            type="button"
            className={active ? 'tile card active' : 'tile card'}
            aria-pressed={active}
            onClick={() => onChoose(active ? '' : status)}
          >
            <span className={`tile-icon ${pill}`}>
              <Icon name={icon} size={22} />
            </span>
            <span>
              <span className="caption tile-label">{label}</span>
              <span className="tile-count">{counts?.[status] ?? ''}</span>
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
