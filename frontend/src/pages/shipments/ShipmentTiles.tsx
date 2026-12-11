import type { ShipmentCounts, ShipmentStatus } from '../../api/types.ts'
import { Icon } from '../../components/Icon.tsx'
import { SHIPMENT_STATUSES, TILE_STATUSES } from './labels.ts'

type Props = { counts: ShipmentCounts | null; chosen: string; onChoose: (status: ShipmentStatus | '') => void }

/** How many shipments are delayed or flagged. Each is a button that lists only those; the chosen one clears it. */
export function ShipmentTiles({ counts, chosen, onChoose }: Props) {
  return (
    <div className="tiles">
      {TILE_STATUSES.map((status) => {
        const { label, icon, pill } = SHIPMENT_STATUSES[status]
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
