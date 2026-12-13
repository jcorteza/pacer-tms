import type { FinancialCounts } from '../../api/types.ts'
import { FilterTiles } from '../../components/FilterTiles.tsx'
import { TILES } from './labels.ts'

/** What the tiles are filtering by: one status, or overdue, or nothing. */
export type Focus = '' | 'blocked' | 'flagged' | 'disputed' | 'overdue'

type Props = { counts: FinancialCounts | null; chosen: Focus; onChoose: (focus: Focus) => void }

/** How many invoices need attention, each tile a filter. */
export const FinancialTiles = (props: Props) => <FilterTiles tiles={TILES} {...props} />
