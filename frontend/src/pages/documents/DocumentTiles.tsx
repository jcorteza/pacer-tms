import type { DocumentCounts, DocumentStatus } from '../../api/types.ts'
import { FilterTiles } from '../../components/FilterTiles.tsx'
import { DOCUMENT_STATUSES } from './labels.ts'

const TILES = (['requested', 'flagged', 'blocked'] as const).map((status) => ({ key: status, ...DOCUMENT_STATUSES[status] }))

type Props = { counts: DocumentCounts | null; chosen: string; onChoose: (status: DocumentStatus | '') => void }

/** How many documents need attention, each tile a filter. */
export const DocumentTiles = (props: Props) => <FilterTiles tiles={TILES} {...props} />
