import { act, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AppRoutes } from '../App.tsx'
import { AuthProvider } from '../auth/AuthProvider.tsx'
import { saveSession, type Session } from '../auth/session.ts'
import { session as signedInSession } from './fixtures.ts'

let router: ReturnType<typeof createMemoryRouter>

/** The address the rendered app is on now. */
export const currentLocation = () => router.state.location

/** The browser's Back button. */
export const goBack = () => act(() => router.navigate(-1))

/** Renders the whole app at `route`; pass `session: null` to start signed out. */
export function renderApp(route = '/', { session = signedInSession }: { session?: Session | null } = {}) {
  if (session) saveSession(session)
  router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        ),
      },
    ],
    { initialEntries: [route] },
  )
  return render(<RouterProvider router={router} />)
}
