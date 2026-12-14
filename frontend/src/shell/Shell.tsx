import { Fragment } from 'react'
import { Outlet } from 'react-router'
import { useAuth } from '../auth/useAuth.ts'
import { Icon } from '../components/Icon.tsx'
import { COMPANY_NAME, NAV_ITEMS, navItemsFor } from '../nav.ts'
import { AccountMenu } from './AccountMenu.tsx'
import { AlertsProvider } from './AlertsProvider.tsx'
import { NavRail } from './NavRail.tsx'

/** The signed-in frame: header on top, nav rail on the left, the current page in the middle. */
export function Shell() {
  const { session } = useAuth()

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <Icon name="brand" size={28} color="var(--brand)" />
          <span className="wordmark">Pacer TMS</span>
        </div>
        <div className="divider" />
        <div className="customer">{COMPANY_NAME}</div>
        <div className="spacer" />
        {session && <AccountMenu user={session.user} />}
      </header>
      <AlertsProvider key={session?.id}>
        <div className="body">
          <NavRail items={session ? navItemsFor(session.user) : NAV_ITEMS.filter(({ roles }) => !roles)} />
          <main className="main">
            {/* A different session means different data, so the page starts over and loads it again. */}
            <Fragment key={session?.id}>
              <Outlet />
            </Fragment>
          </main>
        </div>
      </AlertsProvider>
    </div>
  )
}
