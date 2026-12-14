import type { ShipmentRow, UnplannedOrder } from '../../api/types.ts'
import { contentsLabel, dateTimeLabel } from '../../components/format.ts'
import { Icon } from '../../components/Icon.tsx'
import { destinationLabel } from '../orders/labels.ts'
import { SHIPMENT_STATUSES } from './labels.ts'

export function ShipmentStatusPill({ status }: { status: ShipmentRow['status'] }) {
  const { label, icon, pill } = SHIPMENT_STATUSES[status]
  return (
    <span className={`pill ${pill}`}>
      <Icon name={icon} size={16} />
      {label}
    </span>
  )
}

type AllProps = { shipments: ShipmentRow[]; onOpen: (shipment: ShipmentRow) => void }

/** Every shipment, a row to open it. */
export function AllShipmentsTable({ shipments, onOpen }: AllProps) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Shipment</th>
            <th>Status</th>
            <th>Mode</th>
            <th>Contents</th>
            <th>Carrier</th>
            <th>Destination</th>
            <th>Estimated delivery</th>
          </tr>
        </thead>
        <tbody>
          {shipments.map((shipment) => (
            <tr key={shipment.id} className="clickable" onClick={() => onOpen(shipment)}>
              <td>
                {/* A button, so keyboards and screen readers get what a click anywhere on the row does. */}
                <button type="button" className="row-btn">
                  {shipment.code}
                </button>
              </td>
              <td>
                <ShipmentStatusPill status={shipment.status} />
              </td>
              <td>{shipment.mode}</td>
              <td>{contentsLabel(shipment.itemCount, shipment.container, shipment.item.name)}</td>
              <td>
                {shipment.carrier ? (
                  <>
                    <div>{shipment.carrier.name}</div>
                    <div className="caption">
                      {shipment.carrier.contactName} · {shipment.carrier.contactPhone}
                    </div>
                  </>
                ) : (
                  'Not assigned'
                )}
              </td>
              <td>{destinationLabel(shipment.destination)}</td>
              <td>{shipment.estimatedDeliveryAt ? dateTimeLabel(shipment.estimatedDeliveryAt) : 'Not set'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

type UnplannedProps = { orders: UnplannedOrder[]; canPlan: boolean; onPlan: (order: UnplannedOrder) => void }

/** The orders with something left to ship; for planners a row opens its plan. */
export function UnplannedTable({ orders, canPlan, onPlan }: UnplannedProps) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Order</th>
            <th>Client and destination</th>
            <th>Left to ship</th>
            <th>Requested delivery</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.orderId} className={canPlan ? 'clickable' : undefined} onClick={canPlan ? () => onPlan(order) : undefined}>
              <td>
                {canPlan ? (
                  <button type="button" className="row-btn">
                    {order.code}
                  </button>
                ) : (
                  order.code
                )}
              </td>
              <td>
                <div>{order.client}</div>
                <div className="caption">{destinationLabel(order.destination)}</div>
              </td>
              <td>
                {order.lines.map((line) => (
                  <div key={line.itemId}>{contentsLabel(line.remaining, line.container, line.name)}</div>
                ))}
              </td>
              <td>{dateTimeLabel(order.requestedDeliveryAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
