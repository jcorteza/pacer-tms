import { Navigate, Route, Routes } from 'react-router'
import { RequireAuth } from './auth/RequireAuth.tsx'
import { RequireRole } from './auth/RequireRole.tsx'
import { MANAGEMENT_ROLES } from './auth/roles.ts'
import { useAuth } from './auth/useAuth.ts'
import { navItemsFor } from './nav.ts'
import { OrdersPage } from './pages/OrdersPage.tsx'
import { DocumentsPage } from './pages/DocumentsPage.tsx'
import { CarriersPage } from './pages/CarriersPage.tsx'
import { ClientsPage } from './pages/ClientsPage.tsx'
import { ConfigurationPage } from './pages/ConfigurationPage.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { FinancialsPage } from './pages/FinancialsPage.tsx'
import { ShipmentsPage } from './pages/ShipmentsPage.tsx'
import { SchedulePage } from './pages/SchedulePage.tsx'
import { SettingsPage } from './pages/SettingsPage.tsx'
import { TeamPage } from './pages/TeamPage.tsx'
import { Shell } from './shell/Shell.tsx'

/** Sends the user to the first page in the nav they can see. */
function FirstPage() {
  const { session } = useAuth()
  const [first] = navItemsFor(session!.user)
  return <Navigate to={first.path} replace />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <Shell />
          </RequireAuth>
        }
      >
        {/* The app opens on the first page in the nav that the user can see. */}
        <Route index element={<FirstPage />} />
        <Route path="financials" element={<FinancialsPage />} />
        <Route path="shipments/:id?" element={<ShipmentsPage />} />
        <Route
          path="configuration"
          element={
            <RequireRole roles={MANAGEMENT_ROLES}>
              <ConfigurationPage />
            </RequireRole>
          }
        />
        <Route path="schedule" element={<SchedulePage />} />
        <Route path="orders/:id?" element={<OrdersPage />} />
        <Route path="documents" element={<DocumentsPage />} />
        <Route path="carriers" element={<CarriersPage />} />
        <Route path="clients" element={<ClientsPage />} />
        <Route path="team" element={<TeamPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
