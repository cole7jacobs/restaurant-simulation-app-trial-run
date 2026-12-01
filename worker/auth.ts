import { leaderboard } from './leaderboard'
import { professorImport } from './professor-import'
import { importRounds } from '../shared/results'
import { professorRfi } from './professor-rfi'
import type { D1Database } from '@cloudflare/workers-types'
import { Hono, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { studentDecisions } from './student-decisions'
import { hashPassword, verifyPassword } from './password.mjs'
import { ownedSimulation, simulations } from './simulations'

export type Account = {
  userId: number
  name: string
  role: 'student' | 'professor'
  teamId: number | null
  teamName: string | null
  simulationId: number | null
  simulationName: string | null
  roundCount: number | null
}

export type AuthEnv = { Bindings: {
  DB: D1Database
  PRESENTATION_HOST?: string
  INSTRUCTOR_ACCESS_CODE?: string
}; Variables: { account: Account; expiresAt: number } }

const SESSION_AGE = 8 * 60 * 60
const LOGIN_WINDOW = 300
const COOKIE = '__Host-restaurant-session'
const LOCAL_COOKIE = 'restaurant-local-session'
const accountFields = `u.UserID AS userId, u.Name AS name, u.Role AS role,
  t.TeamID AS teamId, t.TeamName AS teamName,
  sim.SimulationID AS simulationId, sim.SimulationName AS simulationName, sim.RoundCount AS roundCount`
const accountJoin = `LEFT JOIN Team t ON t.TeamID = u.TeamID
  LEFT JOIN SimulationTeam st ON st.TeamID = t.TeamID
  LEFT JOIN Simulation sim ON sim.SimulationID = st.SimulationID`
const eligible = "((u.Role = 'student' AND t.TeamID IS NOT NULL AND sim.SimulationID IS NOT NULL) OR (u.Role = 'professor' AND u.TeamID IS NULL))"

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function digest(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))))
}

async function sameSecret(provided: string, expected: string) {
  const encoder = new TextEncoder()
  const hashes = await Promise.all([provided, expected].map(async (value) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))))
  let difference = 0
  for (let index = 0; index < hashes[0].length; index += 1) difference |= hashes[0][index] ^ hashes[1][index]
  return difference === 0
}

function localHttp(url: URL) {
  return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
}

export function sessionCookies(url: URL) {
  const local = localHttp(url)
  return {
    name: local ? LOCAL_COOKIE : COOKIE,
    options: { path: '/', secure: !local, httpOnly: true, sameSite: 'Lax' as const },
  }
}

export async function createSessionForUser(db: D1Database, userId: number, url: URL) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)))
  await db.prepare('INSERT INTO AuthSession (TokenHash, UserID, ExpiresAt) VALUES (?, ?, ?)')
    .bind(await digest(token), userId, nowSeconds() + SESSION_AGE).run()
  return { token, ...sessionCookies(url) }
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000)
}

export const requireSession: MiddlewareHandler<AuthEnv> = async (c, next) => {
  const { name } = sessionCookies(new URL(c.req.url))
  const token = getCookie(c, name)
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return c.json({ error: 'Sign in required.' }, 401)

  const account = await c.env.DB.prepare(`
    SELECT ${accountFields}, s.ExpiresAt AS expiresAt FROM AuthSession s JOIN User u USING (UserID) ${accountJoin}
    WHERE s.TokenHash = ? AND s.ExpiresAt > ? AND ${eligible}
  `).bind(await digest(token), nowSeconds()).first<Account & { expiresAt: number }>()
  if (!account) return c.json({ error: 'Session expired or invalid. Sign in again.' }, 401)
  const { expiresAt, ...identity } = account
  c.set('account', identity)
  c.set('expiresAt', expiresAt)
  await next()
}

export function requireRole(role: Account['role']): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    if (c.get('account').role !== role) return c.json({ error: 'Access denied.' }, 403)
    await next()
  }
}

export const authRoutes = new Hono<AuthEnv>()

authRoutes.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  const url = new URL(c.req.url)
  if (!localHttp(url) && url.protocol !== 'https:') return c.json({ error: 'HTTPS required.' }, 403)
  if (c.req.method === 'POST' && c.req.header('Origin') !== url.origin) {
    return c.json({ error: 'Invalid request origin.' }, 403)
  }
  await next()
})

authRoutes.onError(() => new Response(JSON.stringify({ error: 'The service is temporarily unavailable.' }), {
  status: 503,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
}))

authRoutes.post('/auth/register-professor', bodyLimit({
  maxSize: 4096,
  onError: (c) => c.json({ error: 'Request too large.' }, 413),
}), async (c) => {
  if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json') {
    return c.json({ error: 'Expected JSON.' }, 415)
  }
  if (!c.env.INSTRUCTOR_ACCESS_CODE) return c.json({ error: 'Professor registration is not configured.' }, 503)
  const input = await c.req.json<Record<string, unknown>>().catch(() => null)
  const name = typeof input?.name === 'string' ? input.name.trim() : ''
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : ''
  const password = typeof input?.password === 'string' ? input.password : ''
  const confirmation = typeof input?.confirmPassword === 'string' ? input.confirmPassword : ''
  const accessCode = typeof input?.accessCode === 'string' ? input.accessCode : ''
  if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 100) {
    return c.json({ error: 'Enter a name and valid email address.' }, 400)
  }
  if (password.length < 12 || password.length > 256 || password !== confirmation) {
    return c.json({ error: 'Passwords must match and contain at least 12 characters.' }, 400)
  }
  const now = nowSeconds()
  const ip = c.req.header('CF-Connecting-IP') ?? 'local'
  const client = await digest(`register-professor:${ip}`)
  const [, limit] = await c.env.DB.batch<{ Attempts: number }>([
    c.env.DB.prepare('DELETE FROM LoginRateLimit WHERE ExpiresAt <= ?').bind(now),
    c.env.DB.prepare(`INSERT INTO LoginRateLimit (ClientHash, ExpiresAt, Attempts) VALUES (?, ?, 1)
      ON CONFLICT (ClientHash) DO UPDATE SET Attempts = MIN(Attempts + 1, 101)
      RETURNING Attempts`).bind(client, now + LOGIN_WINDOW),
  ])
  if (limit.results.some(({ Attempts }) => Attempts > 8)) {
    return c.json({ error: 'Too many attempts. Try again later.' }, 429, { 'Retry-After': String(LOGIN_WINDOW) })
  }
  if (!(await sameSecret(accessCode, c.env.INSTRUCTOR_ACCESS_CODE))) {
    return c.json({ error: 'The instructor access code is invalid.' }, 403)
  }
  if (await c.env.DB.prepare('SELECT 1 FROM User WHERE Email = ? COLLATE NOCASE').bind(email).first()) {
    return c.json({ error: 'An account with that email already exists.' }, 409)
  }
  const passwordHash = await hashPassword(password)
  try {
    const account = await c.env.DB.prepare(`
      INSERT INTO User (Email, PasswordHash, Name, Role, TeamID)
      VALUES (?, ?, ?, 'professor', NULL)
      RETURNING UserID AS userId, Name AS name, Role AS role
    `).bind(email, passwordHash, name).first<{ userId: number; name: string; role: 'professor' }>()
    return c.json({ account: { ...account, teamId: null, teamName: null, simulationId: null,
      simulationName: null, roundCount: null } }, 201)
  } catch {
    return c.json({ error: 'An account with that email already exists.' }, 409)
  }
})

authRoutes.post('/auth/login', bodyLimit({
  maxSize: 4096,
  onError: (c) => c.json({ error: 'Request too large.' }, 413),
}), async (c) => {
  if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json') {
    return c.json({ error: 'Expected JSON.' }, 415)
  }
  const input = await c.req.json<{ email?: unknown; password?: unknown }>().catch(() => null)
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : ''
  const password = typeof input?.password === 'string' ? input.password : ''
  const invalid = { error: 'Invalid email or password.' }
  if (!email || email.length > 100 || !password || password.length > 256) return c.json(invalid, 401)

  const db = c.env.DB
  const now = nowSeconds()
  const ip = c.req.header('CF-Connecting-IP') ?? 'local'
  const client = await digest(`ip:${ip}`)
  const identity = await digest(`login:${ip}:${email}`)
  const [, , limit] = await db.batch<{ ClientHash: string; Attempts: number }>([
    db.prepare('DELETE FROM LoginRateLimit WHERE ExpiresAt <= ?').bind(now),
    db.prepare('DELETE FROM AuthSession WHERE ExpiresAt <= ?').bind(now),
    db.prepare(`
      INSERT INTO LoginRateLimit (ClientHash, ExpiresAt, Attempts) VALUES (?, ?, 1), (?, ?, 1)
      ON CONFLICT (ClientHash) DO UPDATE SET Attempts = MIN(Attempts + 1, 101)
      RETURNING ClientHash, Attempts
    `).bind(client, now + LOGIN_WINDOW, identity, now + LOGIN_WINDOW),
  ])
  if (limit.results.some((row) => row.Attempts > (row.ClientHash === client ? 100 : 8))) return c.json({ error: 'Too many attempts. Try again later.' }, 429, {
    'Retry-After': String(LOGIN_WINDOW),
  })

  const user = await db.prepare(`
    SELECT ${accountFields}, u.PasswordHash AS passwordHash FROM User u ${accountJoin}
    WHERE u.Email = ? COLLATE NOCASE AND ${eligible}
  `).bind(email).first<Account & { passwordHash: string }>()
  if (!(await verifyPassword(password, user?.passwordHash)) || !user) return c.json(invalid, 401)

  const token = hex(crypto.getRandomValues(new Uint8Array(32)))
  const { name, options } = sessionCookies(new URL(c.req.url))
  const previous = getCookie(c, name)
  const insert = db.prepare('INSERT INTO AuthSession (TokenHash, UserID, ExpiresAt) VALUES (?, ?, ?)')
    .bind(await digest(token), user.userId, now + SESSION_AGE)
  if (previous && /^[a-f0-9]{64}$/.test(previous)) {
    await db.batch([db.prepare('DELETE FROM AuthSession WHERE TokenHash = ?').bind(await digest(previous)), insert])
  } else {
    await insert.run()
  }
  setCookie(c, name, token, { ...options, maxAge: SESSION_AGE })
  const { passwordHash: _, ...account } = user
  return c.json({ account, expiresAt: now + SESSION_AGE })
})

authRoutes.post('/auth/logout', async (c) => {
  const { name, options } = sessionCookies(new URL(c.req.url))
  const token = getCookie(c, name)
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    await c.env.DB.prepare('DELETE FROM AuthSession WHERE TokenHash = ?').bind(await digest(token)).run()
  }
  deleteCookie(c, name, options)
  return c.body(null, 204)
})

authRoutes.get('/auth/session', requireSession, (c) => c.json({ account: c.get('account'), expiresAt: c.get('expiresAt') }))

authRoutes.use('/student/*', requireSession, requireRole('student'))
authRoutes.route('/student', studentDecisions)
authRoutes.route('/student/leaderboard', leaderboard)
authRoutes.get('/student/team/:teamId?', async (c) => {
  const { teamId } = c.get('account')
  const requested = c.req.param('teamId')
  if (requested !== undefined && requested !== String(teamId)) {
    return c.json({ error: 'Access denied.' }, 403)
  }
  const team = await c.env.DB.prepare(`SELECT t.TeamID, t.TeamName, st.FirmNumber, st.SimulationID,
    s.SimulationName, s.RoundCount, s.Status FROM Team t JOIN SimulationTeam st USING (TeamID)
    JOIN Simulation s USING (SimulationID)
    WHERE t.TeamID = ?`)
    .bind(teamId).first()
  return team ? c.json({ team }) : c.json({ error: 'Team unavailable.' }, 404)
})

authRoutes.get('/student/results/:round', async (c) => {
  const round = Number(c.req.param('round'))
  if (!importRounds.includes(round)) return c.json({ error: 'Choose a round from Q1 through Q7.' }, 400)
  const teamId = c.get('account').teamId
  const db = c.env.DB
  const [metrics, menu] = await db.batch([
    db.prepare(`SELECT m.* FROM TeamMetrics m JOIN SimulationTeam st USING (TeamID)
      JOIN SimulationResultImportScoped imported
        ON imported.SimulationID = st.SimulationID AND imported.RoundNumber = m.RoundNumber
      WHERE m.TeamID = ? AND m.RoundNumber = ?
      AND EXISTS (SELECT 1 FROM json_each(imported.TeamMapping) WHERE json_extract(value, '$[1]') = m.TeamID)`).bind(teamId, round),
    db.prepare(`SELECT r.*, i.ItemName FROM MenuItemResult r JOIN MenuItem i USING (MenuItemID)
      WHERE r.TeamID = ? AND r.RoundNumber = ? ORDER BY r.ResultSlot`).bind(teamId, round),
  ])
  if (!metrics.results.length) return c.json({ error: 'No imported results for this round.' }, 404)
  return c.json({ round, metrics: metrics.results[0], menu: menu.results })
})

authRoutes.use('/professor/*', requireSession, requireRole('professor'))
authRoutes.route('/professor/leaderboard', leaderboard)
authRoutes.route('/professor', simulations)
authRoutes.route('/professor', professorRfi)
authRoutes.route('/professor', professorImport)
authRoutes.get('/professor/submissions', async (c) => {
  const simulationId = Number(c.req.query('simulationId'))
  if (!Number.isSafeInteger(simulationId) || simulationId < 1) return c.json({ error: 'Choose a simulation.' }, 400)
  if (!(await ownedSimulation(c.env.DB, c.get('account').userId, simulationId))) {
    return c.json({ error: 'Simulation not found.' }, 404)
  }
  const { results } = await c.env.DB.prepare(`
    SELECT t.TeamID, t.TeamName, t.FirmNumber, d.RoundNumber, d.SubmittedAt
    FROM SimulationTeam st JOIN Team t USING (TeamID) LEFT JOIN TeamDecision d USING (TeamID)
    WHERE st.SimulationID = ?
    ORDER BY t.TeamName, t.TeamID, d.RoundNumber DESC
  `).bind(simulationId).all()
  return c.json({ submissions: results })
})
