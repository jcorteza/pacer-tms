import type { ReactNode } from 'react'
import type { Carrier } from '../../api/types.ts'
import { dateLabel, moneyLabel } from '../../components/format.ts'
import { RecordLink } from '../../components/RecordLink.tsx'
import { shipmentPath } from '../../components/paths.ts'
import { priceLabel, shipmentLabel } from './describe.ts'
import { PreferredState } from './PreferredState.tsx'

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="modal-section">
    <h3>{title}</h3>
    {children}
  </section>
)

const Detail = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="detail">
    <dt className="caption">{label}</dt>
    <dd>{children}</dd>
  </div>
)

const Tags = ({ items }: { items: string[] }) =>
  items.length === 0 ? (
    <span>None</span>
  ) : (
    <div className="chip-group">
      {items.map((item) => (
        <span key={item} className="tag">
          {item}
        </span>
      ))}
    </div>
  )

/** View mode: everything about a carrier, with nothing to type in. */
export function CarrierDetails({ carrier, onEdit }: { carrier: Carrier; onEdit?: () => void }) {
  const last = carrier.lastShipment

  return (
    <>
      {(carrier.preferred || onEdit) && (
        <div className="modal-section modal-section-subtle preferred-bar">
          {carrier.preferred && <PreferredState />}
          {onEdit && (
            <button type="button" className="btn-secondary" onClick={onEdit}>
              Edit
            </button>
          )}
        </div>
      )}
      <section className="modal-section" aria-label="Accounting contact">
        <h3>Accounting contact</h3>
        {carrier.accountingContactName ? (
          <dl className="details">
            <Detail label="Name">{carrier.accountingContactName}</Detail>
            <Detail label="Email">{carrier.accountingContactEmail}</Detail>
            <Detail label="Phone">{carrier.accountingContactPhone}</Detail>
          </dl>
        ) : (
          <p className="caption">Not set. The contact person is used.</p>
        )}
      </section>
      <Section title="Contact">
        <dl className="details">
          <Detail label="Contact name">{carrier.contactName}</Detail>
          <Detail label="Email">{carrier.contactEmail}</Detail>
          <Detail label="Phone">{carrier.contactPhone}</Detail>
        </dl>
      </Section>
      <Section title="Modes">
        <Tags items={carrier.modes} />
      </Section>
      <Section title="Service levels">
        <Tags items={carrier.serviceLevels} />
      </Section>
      <Section title="Routes covered">
        {carrier.routes.length === 0 ? (
          <span>None</span>
        ) : (
          <ul className="plain-list">
            {carrier.routes.map((route) => (
              <li key={route}>{route}</li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Basic pricing">
        <dl className="details">
          <Detail label="Rate">{priceLabel(carrier)}</Detail>
          <Detail label="Minimum charge">{carrier.minimumCharge ? moneyLabel(carrier.minimumCharge) : 'Not set'}</Detail>
        </dl>
      </Section>
      <Section title="Shipments">
        <dl className="details">
          <Detail label="Active">{carrier.activeShipments}</Detail>
          <Detail label="Last shipment">
            {last ? (
              <>
                <RecordLink to={shipmentPath(last.id)}>{shipmentLabel(last)}</RecordLink>, {dateLabel(last.sentAt)}
              </>
            ) : (
              'None'
            )}
          </Detail>
        </dl>
      </Section>
      <Section title="Notes">
        <span>{carrier.notes ?? 'None'}</span>
      </Section>
    </>
  )
}
