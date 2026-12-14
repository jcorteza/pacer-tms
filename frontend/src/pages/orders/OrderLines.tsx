import type { OrderDetails } from '../../api/types.ts'
import { RecordLink } from '../../components/RecordLink.tsx'
import { shipmentPath } from '../../components/paths.ts'
import { sentenceCase } from './labels.ts'

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="modal-section" aria-label={title}>
    <h3>{title}</h3>
    {children}
  </section>
)

/** What the client ordered. Each weight is the item's weight times the quantity. */
export function ItemsSection({ items }: { items: OrderDetails['items'] }) {
  return (
    <Section title="Items">
      <table className="table">
        <thead>
          <tr>
            <th>SKU</th>
            <th>Description</th>
            <th className="end">Qty</th>
            <th className="end">Weight (lb)</th>
          </tr>
        </thead>
        <tbody>
          {items.map((line) => (
            <tr key={line.itemId}>
              <td className="num">{line.sku}</td>
              <td>{line.name}</td>
              <td className="num end">{line.quantity}</td>
              <td className="num end">{Number(line.weightLbs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  )
}

/** The order's shipments, once they are planned. They are looked at here, not changed. */
export function ShipmentsSection({ shipments }: { shipments: OrderDetails['shipments'] }) {
  return (
    <Section title="Shipments">
      {shipments.length === 0 ? (
        <p className="caption">Shipments haven’t been planned yet. They are planned on the Shipments page.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Shipment</th>
              <th>Item</th>
              <th className="end">Qty</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {shipments.map((shipment) => (
              <tr key={shipment.id}>
                <td className="num">
                  <RecordLink to={shipmentPath(shipment.id)}>{shipment.number}</RecordLink>
                </td>
                <td>{shipment.name}</td>
                <td className="num end">{shipment.quantity}</td>
                <td>{sentenceCase(shipment.status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}
