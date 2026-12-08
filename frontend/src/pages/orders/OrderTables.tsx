import type { OrderRow } from '../../api/types.ts'
import { calendarDayLabel } from '../../components/format.ts'
import { Icon } from '../../components/Icon.tsx'
import { destinationLabel, ORDER_STATUSES } from './labels.ts'

export function StatusPill({ status }: { status: OrderRow['status'] }) {
  const { label, icon, pill } = ORDER_STATUSES[status]
  return (
    <span className={`pill ${pill}`}>
      <Icon name={icon} size={16} />
      {label}
    </span>
  )
}

/** The estimate, or until there is one the date the client asked for, saying so. */
function Estimate({ order }: { order: OrderRow }) {
  if (order.estimatedDeliveryAt) return <>{calendarDayLabel(order.estimatedDeliveryAt)}</>
  return (
    <>
      <div>{calendarDayLabel(order.requestedDeliveryAt)}</div>
      <div className="caption">Requested</div>
    </>
  )
}

const shipmentsLabel = ({ shipmentsShipped, shipmentsTotal }: OrderRow) =>
  shipmentsTotal === 0 ? 'Not planned' : `${shipmentsShipped} of ${shipmentsTotal} shipped`

type Props = { orders: OrderRow[]; onOpen: (order: OrderRow) => void }

/** A row's number is a button, so keyboards and screen readers get what a click anywhere on the row does. */
const OrderNumber = ({ order }: { order: OrderRow }) => (
  <button type="button" className="row-btn">
    {order.code}
  </button>
)

export function NeedsAttentionTable({ orders, onOpen }: Props) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Order</th>
            <th>Client</th>
            <th>Status</th>
            <th>Note</th>
            <th>Estimated delivery</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} className="clickable" onClick={() => onOpen(order)}>
              <td>
                <OrderNumber order={order} />
              </td>
              <td>{order.client}</td>
              <td>
                <StatusPill status={order.status} />
              </td>
              <td>{order.notes}</td>
              <td>
                <Estimate order={order} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function AllOrdersTable({ orders, onOpen }: Props) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Order</th>
            <th>Client</th>
            <th>Destination</th>
            <th>Estimated delivery</th>
            <th>Status</th>
            <th>Shipments</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} className="clickable" onClick={() => onOpen(order)}>
              <td>
                <OrderNumber order={order} />
              </td>
              <td>{order.client}</td>
              <td>{destinationLabel(order.destination)}</td>
              <td>
                <Estimate order={order} />
              </td>
              <td>
                <StatusPill status={order.status} />
              </td>
              <td>{shipmentsLabel(order)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
