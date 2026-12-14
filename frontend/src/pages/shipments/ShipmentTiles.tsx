import type { ShipmentCounts, ShipmentStatus } from '../../api/types.ts'
import { FilterTiles } from '../../components/FilterTiles.tsx'
import { SHIPMENT_STATUSES, TILE_STATUSES } from './labels.ts'

const TILES = TILE_STATUSES.map((status) => ({ key: status, ...SHIPMENT_STATUSES[status] }))

type Props = { counts: ShipmentCounts | null; chosen: string; onChoose: (status: ShipmentStatus | '') => void }

/** How many shipments are delayed or flagged, each tile a filter. */
export const ShipmentTiles = (props: Props) => <FilterTiles tiles={TILES} {...props} />
