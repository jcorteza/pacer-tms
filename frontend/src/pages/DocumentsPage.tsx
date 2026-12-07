import { useCallback, useEffect, useState } from 'react'
import { getDocumentCounts, listDocuments } from '../api/documents.ts'
import type { Page } from '../api/client.ts'
import type { DocumentCounts, DocumentRow } from '../api/types.ts'
import { DEMO_DISABLED, isDemoMode } from '../auth/demo.ts'
import { DOCUMENT_WRITERS, hasAnyRole } from '../auth/roles.ts'
import { useAuth } from '../auth/useAuth.ts'
import { Icon } from '../components/Icon.tsx'
import { Message } from '../components/Message.tsx'
import { Pagination } from '../components/Pagination.tsx'
import { DocumentDialog } from './documents/DocumentDialog.tsx'
import { DocumentFilters } from './documents/DocumentFilters.tsx'
import { type Filters, NO_FILTERS } from './documents/filters.ts'
import { DocumentTable } from './documents/DocumentTable.tsx'
import { DocumentTiles } from './documents/DocumentTiles.tsx'

type Query = Filters & { page: number }

const isFilter = (filters: Filters, query: Query) =>
  filters.type === query.type && filters.status === query.status && filters.id === query.id && filters.party === query.party

/** How long typing pauses before the filters are sent, so a name isn't asked for letter by letter. */
const PAUSE_MS = 300

/** Operational documents such as bills of lading and shipping labels. Everyone may look; some may change them. */
export function DocumentsPage() {
  const { api, session } = useAuth()
  const canWrite = hasAnyRole(session!.user, DOCUMENT_WRITERS)
  const demo = isDemoMode()

  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [query, setQuery] = useState<Query>({ ...NO_FILTERS, page: 1 })
  const [result, setResult] = useState<Page<DocumentRow> | null>(null)
  const [counts, setCounts] = useState<DocumentCounts | null>(null)
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)
  // `true` is the Add dialog; a document is that document's dialog.
  const [dialog, setDialog] = useState<true | DocumentRow | null>(null)
  const { type, id, party } = query

  useEffect(() => {
    if (isFilter(filters, query)) return
    const timer = setTimeout(() => setQuery({ ...filters, page: 1 }), PAUSE_MS)
    return () => clearTimeout(timer)
  }, [filters, query])

  useEffect(() => {
    let current = true
    const { page, type, status, id, party } = query
    listDocuments(api, {
      page,
      type: type || undefined,
      status: status || undefined,
      id: id || undefined,
      party: party || undefined,
    }).then(
      (next) => current && setResult(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, query, version])

  useEffect(() => {
    let current = true
    // Counted among what the filters other than status leave.
    getDocumentCounts(api, { type: type || undefined, id: id || undefined, party: party || undefined }).then(
      (next) => current && setCounts(next),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [api, type, id, party, version])

  const closeAndReload = useCallback(async () => {
    setVersion((v) => v + 1)
    setDialog(null)
  }, [])

  const isFiltered = Boolean(type || query.status || id || party)
  /** A status is a click, not typing, so it applies at once. */
  const chooseStatus = (status: string) => {
    setFilters({ ...filters, status })
    setQuery({ ...filters, status, page: 1 })
  }

  return (
    <>
      <div className="page-header page-header-split">
        <div>
          <h1 className="page-title">Documents</h1>
          <div className="page-intro">
            Operational documents such as bills of lading and shipping labels. Invoices and other accounting documents are in
            Financials.
          </div>
        </div>
        {canWrite && (
          <div className="add-action">
            <button className="btn" type="button" disabled={demo} aria-describedby={demo ? 'add-note' : undefined} onClick={() => setDialog(true)}>
              <Icon name="plus" size={18} />
              Add document
            </button>
            {demo && (
              <span id="add-note" className="caption">
                {DEMO_DISABLED}
              </span>
            )}
          </div>
        )}
      </div>
      {failed && <Message tone="alert">Could not load the documents. Refresh the page to try again.</Message>}
      <DocumentTiles counts={counts} chosen={filters.status} onChoose={chooseStatus} />
      <section className="card table-card" aria-label="Find documents">
        <div className="card-body">
          <h2>Find documents</h2>
          <DocumentFilters filters={filters} onChange={setFilters} />
          <p className="caption">Use any filter on its own or combine them.</p>
        </div>
        {result && result.data.length > 0 && (
          <>
            <DocumentTable documents={result.data} onOpen={setDialog} />
            <Pagination
              page={result.page}
              pageSize={result.pageSize}
              shown={result.data.length}
              total={result.total}
              noun="documents"
              onPage={(page) => setQuery({ ...query, page })}
            />
          </>
        )}
        {result?.data.length === 0 && <div className="empty">{isFiltered ? 'No documents match.' : 'No documents yet.'}</div>}
      </section>
      {dialog && (
        <DocumentDialog
          document={dialog === true ? undefined : dialog}
          readOnly={!canWrite}
          onClose={() => setDialog(null)}
          onSaved={closeAndReload}
        />
      )}
    </>
  )
}
