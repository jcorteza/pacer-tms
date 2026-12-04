/** How a carrier's details read, in the table and the dialog alike. */
import type { Carrier } from '../../api/types.ts'
import { moneyLabel } from '../../components/format.ts'

export const priceLabel = ({ rate, rateUnit }: Carrier) => (rate ? `${moneyLabel(rate)} / ${rateUnit}` : 'Not set')

export const shipmentLabel = ({ orderId, id }: NonNullable<Carrier['lastShipment']>) => `ORD-${orderId}-${id}`

export const fmcsaLabel = ({ fmcsaType, fmcsaNumber }: Carrier) => `${fmcsaType.toUpperCase()} ${fmcsaNumber}`
