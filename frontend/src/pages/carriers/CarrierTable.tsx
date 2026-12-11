import type { Carrier } from '../../api/types.ts'
import { dateLabel } from '../../components/format.ts'
import { RecordLink } from '../../components/RecordLink.tsx'
import { shipmentPath } from '../../components/paths.ts'
import { Icon } from '../../components/Icon.tsx'
import { priceLabel, shipmentLabel } from './describe.ts'

const MODES_SHOWN = 2

function Modes({ modes }: { modes: string[] }) {
  if (modes.length === 0) return 'None'
  const more = modes.length - MODES_SHOWN
  return (
    <div className="chip-group">
      {modes.slice(0, MODES_SHOWN).map((mode) => (
        <span key={mode} className="tag">
          {mode}
        </span>
      ))}
      {more > 0 && <span className="caption">+{more}</span>}
    </div>
  )
}

function CarrierRow({ carrier, onOpen }: { carrier: Carrier; onOpen: () => void }) {
  const last = carrier.lastShipment
  return (
    // The name's button gives keyboards and screen readers the same action as a click on the row.
    <tr className="clickable" onClick={onOpen}>
      <td className="star-col">
        {carrier.preferred && (
          <span role="img" aria-label="Preferred carrier" className="preferred-star">
            <Icon name="star" size={18} />
          </span>
        )}
      </td>
      <td>
        <button type="button" className="row-btn">
          {carrier.name}
        </button>
        {carrier.scac && <div className="caption">SCAC {carrier.scac}</div>}
      </td>
      <td>
        <div>{carrier.contactName}</div>
        <div className="caption">{carrier.contactEmail}</div>
        <div className="caption">{carrier.contactPhone}</div>
      </td>
      <td>
        <Modes modes={carrier.modes} />
      </td>
      <td className="num">{priceLabel(carrier)}</td>
      <td className="num">{carrier.activeShipments}</td>
      <td>
        {last ? (
          <>
            <div className="num">
              <RecordLink to={shipmentPath(last.id)}>{shipmentLabel(last)}</RecordLink>
            </div>
            <div className="caption">{dateLabel(last.sentAt)}</div>
          </>
        ) : (
          'None'
        )}
      </td>
    </tr>
  )
}

export function CarrierTable({ carriers, onOpen }: { carriers: Carrier[]; onOpen: (carrier: Carrier) => void }) {
  const preferred = carriers.filter((carrier) => carrier.preferred).length

  return (
    <section className="card table-card" aria-label="Carriers used">
      <div className="card-head">
        <h2>Carriers used</h2>
        <div className="caption">
          {carriers.length} {carriers.length === 1 ? 'carrier' : 'carriers'} · {preferred} preferred
        </div>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th className="star-col">
                <span className="visually-hidden">Preferred</span>
              </th>
              <th>Carrier</th>
              <th>Contact</th>
              <th>Modes</th>
              <th>Basic pricing</th>
              <th>Shipments</th>
              <th>Last shipment</th>
            </tr>
          </thead>
          <tbody>
            {carriers.map((carrier) => (
              <CarrierRow key={carrier.id} carrier={carrier} onOpen={() => onOpen(carrier)} />
            ))}
          </tbody>
        </table>
      </div>
      {carriers.length === 0 && <div className="empty">No carriers yet.</div>}
    </section>
  )
}
