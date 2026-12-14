type Props = { page: number; pageSize: number; shown: number; total: number; noun: string; onPage: (page: number) => void }

/** "Showing 11–20 of 27 documents" with Previous and Next. */
export function Pagination({ page, pageSize, shown, total, noun, onPage }: Props) {
  const first = (page - 1) * pageSize + 1
  const last = first + shown - 1
  const lastPage = Math.ceil(total / pageSize)

  return (
    <div className="table-foot pagination">
      <span className="caption">
        Showing {first}–{last} of {total} {noun}
      </span>
      <div className="pagination-buttons">
        <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <button type="button" className="btn-secondary" disabled={page >= lastPage} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
    </div>
  )
}
