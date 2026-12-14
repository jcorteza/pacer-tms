import { BILLING_EDITORS, BILLING_VIEWERS, CONFIGURATION_ROLES, hasAnyRole } from '../auth/roles.ts'
import { useAuth } from '../auth/useAuth.ts'
import { Message } from '../components/Message.tsx'
import { NoAccess } from '../components/NoAccess.tsx'
import { BillingSection } from './configuration/BillingSection.tsx'
import { BuildingsSection } from './configuration/BuildingsSection.tsx'
import { ItemsSection } from './configuration/ItemsSection.tsx'
import { SitesSection } from './configuration/SitesSection.tsx'
import { useConfigData } from './configuration/useConfigData.ts'

const WAREHOUSE_SECTIONS = [
  { href: '#sites', label: 'Sites' },
  { href: '#buildings', label: 'Buildings' },
  { href: '#items', label: 'Item locations' },
]
const BILLING_SECTION = { href: '#billing', label: 'Billing' }

/** Every manager opens this page: the warehouse sections are for warehouse and operations management, billing for operations and accounting management. */
export function ConfigurationPage() {
  const { session } = useAuth()
  const warehouse = hasAnyRole(session!.user, CONFIGURATION_ROLES)
  const billing = hasAnyRole(session!.user, BILLING_VIEWERS)

  if (!warehouse && !billing) return <NoAccess title="Configuration" />
  const anchors = [...(warehouse ? WAREHOUSE_SECTIONS : []), ...(billing ? [BILLING_SECTION] : [])]
  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Configuration</h1>
        <div className="anchors">
          {anchors.map(({ href, label }) => (
            <a key={href} className="anchor" href={href}>
              {label}
            </a>
          ))}
        </div>
      </div>
      <div className="config-sections">
        {warehouse && <WarehouseSections />}
        {billing && <BillingSection canEdit={hasAnyRole(session!.user, BILLING_EDITORS)} />}
      </div>
    </>
  )
}

/** Its own component so the data is only requested for users who can see it. */
function WarehouseSections() {
  const { data, failed, reload } = useConfigData()

  return (
    <>
      {failed && !data && (
        <Message tone="alert">Could not load the configuration. Refresh the page to try again.</Message>
      )}
      {data && (
        <>
          <SitesSection data={data} reload={reload} />
          <BuildingsSection data={data} reload={reload} />
          <ItemsSection data={data} reload={reload} />
        </>
      )}
    </>
  )
}
