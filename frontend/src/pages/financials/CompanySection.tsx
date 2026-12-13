import type { ReactNode } from 'react'
import type { AccountingContact } from '../../api/types.ts'

type Props = { name: string; contact: AccountingContact; reference: ReactNode }

/** The company the invoice is with, named as the section's title, then who to write to and what it is for. */
export function CompanySection({ name, contact, reference }: Props) {
  return (
    <section className="modal-section">
      <h3>{name}</h3>
      <div className="contact">
        <span className="caption">Contact</span>
        <div>{contact.name}</div>
        <div>{contact.email}</div>
        <div>{contact.phone}</div>
      </div>
      <div className="contact">
        <span className="caption">Reference</span>
        {reference}
      </div>
    </section>
  )
}
