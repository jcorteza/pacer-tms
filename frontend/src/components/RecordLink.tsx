import { Link } from 'react-router'

/** A link to another record that, inside a clickable row, goes there instead of opening the row. */
export function RecordLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link className="record-link" to={to} onClick={(event) => event.stopPropagation()}>
      {children}
    </Link>
  )
}
