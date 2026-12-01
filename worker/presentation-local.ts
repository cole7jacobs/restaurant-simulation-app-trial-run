import { published } from './published-results'
// Reset routes are registered only by dedicated presentation entry points.
import { Hono } from 'hono'
import app from './index'
import { createSessionForUser, requireRole, requireSession, type AuthEnv } from './auth'

export function createPresentationApp(mode: 'local' | 'hosted') {
const local = new Hono<AuthEnv>()
local.use('*', async (c, next) => {
  const url = new URL(c.req.url)
  const allowed = mode === 'local'
    ? url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    : url.protocol === 'https:' && Boolean(c.env.PRESENTATION_HOST) && url.hostname === c.env.PRESENTATION_HOST
  if (!allowed || (c.req.method === 'POST' && c.req.header('Origin') !== url.origin)) return c.notFound()
  await next()
})
const entry = new Hono<AuthEnv>()
entry.use('*', async (c, next) => {
  const url = new URL(c.req.url)
  const allowed = mode === 'local'
    ? url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    : url.protocol === 'https:' && Boolean(c.env.PRESENTATION_HOST) && url.hostname === c.env.PRESENTATION_HOST
  if (!allowed || c.req.method !== 'POST' || c.req.header('Origin') !== url.origin) return c.notFound()
  await next()
})
entry.post('/enter/:role', async (c) => {
  const role = c.req.param('role')
  if (role !== 'student' && role !== 'professor') return c.notFound()
  const user = await c.env.DB.prepare(`SELECT UserID FROM User WHERE Role = ? AND TeamID IS ${role === 'student' ? 'NOT NULL' : 'NULL'} ORDER BY UserID LIMIT 1`)
    .bind(role).first<{ UserID: number }>()
  if (!user) return c.json({ error: 'Presentation account is not configured.' }, 503)
  const session = await createSessionForUser(c.env.DB, user.UserID, new URL(c.req.url))
  c.header('Cache-Control', 'no-store')
  c.header('Set-Cookie', `${session.name}=${session.token}; Path=/; Max-Age=28800; HttpOnly; SameSite=Lax${session.options.secure ? '; Secure' : ''}`)
  return c.json({ role })
})
local.use('*', requireSession, requireRole('professor'))
local.get('/presentation/status', async (c) => {
  try {
    const marker = await c.env.DB.prepare("SELECT id FROM PresentationSnapshotMarker WHERE id = 'presentation-demo-day-v1'").first()
    return marker ? c.json({ available: true }) : c.notFound()
  } catch { return c.notFound() }
})
local.post('/presentation/reset', async (c) => {
  let body: { confirm?: unknown } | null = null
  try { body = JSON.parse(await c.req.text()) as { confirm?: unknown } } catch { body = null }
  if (body?.confirm !== 'reset-presentation') return c.json({ error: 'Explicit confirmation is required.' }, 400)
  try {
    const marker = await c.env.DB.prepare("SELECT id FROM PresentationSnapshotMarker WHERE id = 'presentation-demo-day-v1'").first()
    if (!marker) return c.notFound()
    const db = c.env.DB
    const checks = await db.prepare('SELECT COUNT(*) AS n FROM Team WHERE TeamID BETWEEN 1 AND 5 AND FirmNumber = TeamID').first<number>('n')
    if (checks !== 5) return c.json({ error: 'Presentation team mappings changed; reset was not applied.' }, 409)
    await db.batch([
      db.prepare('DELETE FROM MenuItemResult WHERE RoundNumber IN (1,2)'),
      db.prepare('DELETE FROM TeamMetrics WHERE RoundNumber IN (1,2)'),
      db.prepare('DELETE FROM SimulationResultImport WHERE RoundNumber IN (1,2)'),
      db.prepare('DELETE FROM MenuItemDecision WHERE RoundNumber = 2'),
      db.prepare('DELETE FROM TeamDecision WHERE RoundNumber = 2'),
      db.prepare('INSERT INTO TeamDecision SELECT * FROM PresentationTeamDecision'),
      db.prepare('INSERT INTO MenuItemDecision SELECT * FROM PresentationMenuItemDecision'),
      db.prepare('INSERT INTO SimulationResultImport SELECT * FROM PresentationSimulationResultImport'),
      db.prepare('INSERT INTO TeamMetrics SELECT * FROM PresentationTeamMetrics'),
      db.prepare('INSERT INTO MenuItemResult SELECT * FROM PresentationMenuItemResult'),
    ])
    return c.json({ status: 'ok' })
  } catch { return c.json({ error: 'Reset could not be completed; the database was not changed.' }, 503) }
})

const presentation = new Hono<AuthEnv>()
// The dedicated presentation experience starts at the presentation selector;
// the normal application's root redirect must not send presenters to /login.
presentation.get('/', (c) => c.redirect('/presentation'))
presentation.get('/login', (c) => c.redirect('/presentation'))
presentation.route('/', published)
presentation.route('/api/presentation', entry)
presentation.route('/api/professor', local)
presentation.all('*', (c) => app.fetch(c.req.raw, c.env, c.executionCtx))
return presentation
}

export default createPresentationApp('local')
