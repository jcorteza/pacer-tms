import { render } from '@testing-library/react'
import { MemoryRouter, useLocation, type Location } from 'react-router'
import { AppRoutes } from '../App.tsx'
import { AuthProvider } from '../auth/AuthProvider.tsx'
import { saveSession, type Session } from '../auth/session.ts'
import { session as signedInSession } from './fixtures.ts'

let location: Location

/** The address the rendered app is on now. */
export const currentLocation = () => location

function LocationProbe() {
  location = useLocation()
  return null
}

/** Renders the whole app at `route`; pass `session: null` to start signed out. */
export function renderApp(route = '/', { session = signedInSession }: { session?: Session | null } = {}) {
  if (session) saveSession(session)
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        <AppRoutes />
        <LocationProbe />
      </AuthProvider>
    </MemoryRouter>,
  )
}
