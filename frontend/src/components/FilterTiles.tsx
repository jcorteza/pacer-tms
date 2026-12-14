import { Icon, type IconName } from './Icon.tsx'

export type Tile<K extends string> = { key: K; label: string; icon: IconName; pill: string }

type Props<K extends string> = {
  tiles: readonly Tile<K>[]
  /** How many each tile covers; null while they load. */
  counts: Partial<Record<K, number>> | null
  chosen: string
  onChoose: (key: K | '') => void
}

/** How many records need attention, a tile each. Each is a button that lists only those; the chosen one clears it. */
export function FilterTiles<K extends string>({ tiles, counts, chosen, onChoose }: Props<K>) {
  return (
    <div className="tiles">
      {tiles.map(({ key, label, icon, pill }) => {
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
