import type { FinancialRow } from '../../api/types.ts'
import { dateLabel, dueLabel, moneyLabel } from '../../components/format.ts'
import { Icon } from '../../components/Icon.tsx'
import { orderPath, shipmentPath } from '../../components/paths.ts'
import { RecordLink } from '../../components/RecordLink.tsx'
import { FINANCIAL_STATUSES } from './labels.ts'

/** What the invoice is for: its order, or the shipments it bills. */
function Reference({ row }: { row: FinancialRow }) {
  if (row.reference.length === 0) return <>None</>
  return (
    <>
      {row.reference.map((ref) => (
        <div key={ref.code}>
          <RecordLink to={ref.kind === 'order' ? orderPath(ref.id) : shipmentPath(ref.id)}>{ref.code}</RecordLink>
        </div>
      ))}
    </>
  )
}

type Props = { rows: FinancialRow[]; onOpen: (row: FinancialRow) => void }

export function FinancialTable({ rows, onOpen }: Props) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Invoice</th>
            <th>Type</th>
            <th>Company</th>
            <th>Reference</th>
            <th>Status</th>
            <th>Date</th>
            <th>Due</th>
            <th className="end">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { label, icon, pill } = FINANCIAL_STATUSES[row.status]
            return (
              <tr key={row.key} className="clickable" onClick={() => onOpen(row)}>
                <td>
                  {/* A button, so keyboards and screen readers get what a click anywhere on the row does. */}
                  <button type="button" className="row-btn">
                    {row.number}
                  </button>
                </td>
                <td>
                  <span className={row.kind === 'incoming' ? 'tag tag-solid' : 'tag'}>{row.kind === 'incoming' ? 'Incoming' : 'Outgoing'}</span>
                </td>
                <td>{row.company}</td>
                <td>
                  <Reference row={row} />
                </td>
                <td>
                  <span className={`pill ${pill}`}>
                    <Icon name={icon} size={16} />
                    {label}
                  </span>
                </td>
                <td>{dateLabel(row.date)}</td>
                <td>
                  <div>{dateLabel(row.deadline)}</div>
                  <div className={row.overdue ? 'caption overdue' : 'caption'}>{dueLabel(row.deadline)}</div>
                </td>
                <td className="num end">{moneyLabel(row.amount)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
