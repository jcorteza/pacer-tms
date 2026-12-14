import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

/**
 * The fake network every test runs against; tests add handlers with `server.use(...)`.
 * By default nothing needs attention, so the nav shows no dots in tests that are about something else.
 */
export const server = setupServer(http.get('*/api/alerts', () => HttpResponse.json({})))
