import type { DocumentRow } from '../../api/types.ts'
import { dateLabel } from '../../components/format.ts'
import { Icon } from '../../components/Icon.tsx'
import { DOCUMENT_STATUSES, DOCUMENT_TYPES } from './labels.ts'

function DocumentLine({ document, onOpen }: { document: DocumentRow; onOpen: () => void }) {
  const status = DOCUMENT_STATUSES[document.status]
  return (
    // The type's button gives keyboards and screen readers the same action as a click on the row;
    // the ID is for the file, so following it doesn't open the dialog.
    <tr className="clickable" onClick={onOpen}>
      <td>
        {document.url ? (
          <a className="table-link strong" href={document.url} download onClick={(event) => event.stopPropagation()}>
            {document.code}
          </a>
        ) : (
          <span className="strong">{document.code}</span>
        )}
      </td>
      <td>
        <button type="button" className="row-btn row-btn-plain" aria-label={`Edit ${document.code}`}>
          {DOCUMENT_TYPES[document.type].label}
        </button>
      </td>
      <td>
        <div>{document.company}</div>
        <div className="caption">{document.companyKind === 'carrier' ? 'Carrier' : 'Client'}</div>
      </td>
      <td>
        <span className={`pill ${status.pill}`}>
          <Icon name={status.icon} size={16} />
          {status.label}
        </span>
      </td>
      <td>{dateLabel(document.createdAt)}</td>
    </tr>
  )
}

export function DocumentTable({ documents, onOpen }: { documents: DocumentRow[]; onOpen: (document: DocumentRow) => void }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Document ID</th>
            <th>Type</th>
            <th>Company</th>
            <th>Status</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {documents.map((document) => (
            <DocumentLine key={document.id} document={document} onOpen={() => onOpen(document)} />
          ))}
        </tbody>
      </table>
    </div>
  )
}
