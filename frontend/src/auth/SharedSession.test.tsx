import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pageOf } from '../test/api.ts'
import { demoSession, demoUser, operationsReportees, session, warehouseReportees } from '../test/fixtures.ts'
import { renderApp } from '../test/render.tsx'
import { server } from '../test/server.ts'
import { loadSession, saveSession } from './session.ts'

/** The session another tab gets when it starts a new demo, told apart on screen by the user's name. */
const newerSession = {
  ...demoSession,
  id: 'b1b1b1b1-2222-4333-8444-555555555555',
  user: { ...demoUser, lastName: 'Newer' },
}

/** What the browser gives a newly opened tab: the same localStorage, but its own empty sessionStorage. */
const openNewTab = () => sessionStorage.clear()
/** The event the browser sends this tab after another tab writes to the shared storage. */
const announceChangeFromAnotherTab = () =>
  window.dispatchEvent(new StorageEvent('storage', { key: 'pacer.session', storageArea: localStorage }))

function serveDemoSignIn() {
  const requests: Request[] = []
  server.use(
    http.post('*/api/sessions', ({ request }) => {
      requests.push(request)
      return HttpResponse.json(demoSession, { status: 201 })
    }),
  )
  return requests
}

/** `GET /team` answers with different people for each session, so the screen shows whose data it holds. */
function serveTeamPerSession({ rejectOld }: { rejectOld?: () => void } = {}) {
  server.use(
    http.get('*/api/team', ({ request }) => {
      const sessionId = request.headers.get('x-session-id')
      if (sessionId === demoSession.id && rejectOld) {
        rejectOld()
        return new HttpResponse(null, { status: 401 })
      }
      return HttpResponse.json(pageOf(sessionId === newerSession.id ? operationsReportees : warehouseReportees))
    }),
  )
}

const accountButton = (name: string) => screen.findByRole('button', { name: `Account: ${name}` })

describe('sharing the demo session between tabs', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_DEMO_MODE', 'true')
  })

  it('given a tab already signed in, a new tab uses its session without starting another', async () => {
    const signIns = serveDemoSignIn()
    const first = renderApp('/settings', { session: null })
    await accountButton('Demo U.')
    first.unmount()

    openNewTab()
    renderApp('/settings', { session: null })

    expect(await accountButton('Demo U.')).toBeInTheDocument()
    expect(signIns).toHaveLength(1)
  })

  it('given another tab starts a new session, switches to it and reloads the page data', async () => {
    const signIns = serveDemoSignIn()
    serveTeamPerSession()
    renderApp('/team', { session: demoSession })
    await screen.findByRole('row', { name: /Aisha Bello/ })

    saveSession(newerSession)
    announceChangeFromAnotherTab()

    expect(await accountButton('Demo N.')).toBeInTheDocument()
    await userEvent.setup().click(await screen.findByRole('button', { name: /^Operations/ }))
    expect(await screen.findByRole('row', { name: /Gabriela Santos/ })).toBeInTheDocument()
    expect(signIns).toHaveLength(0)
  })

  it("given a request with the old session is refused after another tab replaced it, keeps the new session", async () => {
    const signIns = serveDemoSignIn()
    // The other tab's new session lands just before this tab's old request is refused, with no event yet.
    serveTeamPerSession({ rejectOld: () => saveSession(newerSession) })

    renderApp('/team', { session: demoSession })

    expect(await accountButton('Demo N.')).toBeInTheDocument()
    expect(loadSession()?.id).toBe(newerSession.id)
    expect(signIns).toHaveLength(0)
  })
})

describe('outside demo mode', () => {
  it('keeps a sign-in to its own tab, so a new tab asks to sign in', () => {
    const first = renderApp('/settings', { session })
    first.unmount()

    openNewTab()
    renderApp('/settings', { session: null })

    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  })
})
