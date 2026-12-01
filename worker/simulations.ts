import type { D1Database } from '@cloudflare/workers-types'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { AuthEnv } from './auth'
import { hashPassword } from './password.mjs'

export type SimulationRecord = {
  SimulationID: number
  SimulationName: string
  TeamCount: number
  RoundCount: number
  CreatedAt: string
  Status: 'active' | 'archived'
}

type TeamRecord = {
  TeamID: number
  TeamName: string
  FirmNumber: number | null
  SimulationID: number
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {}
}

function text(value: unknown, max: number) {
  return typeof value === 'string' && value.trim() && value.trim().length <= max ? value.trim() : null
}

function email(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return normalized.length <= 100 && emailPattern.test(normalized) ? normalized : null
}

function password(value: unknown) {
  return typeof value === 'string' && value.length >= 12 && value.length <= 256 ? value : null
}

function integer(value: unknown, minimum: number, maximum: number) {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum ? value : null
}

function positiveId(raw: string) {
  if (!/^\d+$/.test(raw)) return null
  const value = Number(raw)
  return Number.isSafeInteger(value) && value > 0 ? value : null
}

function randomId() {
  return (crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff) || 1
}

export async function ownedSimulation(db: D1Database, professorUserId: number, simulationId: number) {
  return db.prepare(`
    SELECT SimulationID, SimulationName, TeamCount, RoundCount, CreatedAt, Status
    FROM Simulation WHERE SimulationID = ? AND ProfessorUserID = ?
  `).bind(simulationId, professorUserId).first<SimulationRecord>()
}

export async function studentSimulation(db: D1Database, teamId: number | null) {
  if (teamId === null) return null
  return db.prepare(`
    SELECT s.SimulationID, s.SimulationName, s.TeamCount, s.RoundCount, s.CreatedAt, s.Status
    FROM SimulationTeam st JOIN Simulation s USING (SimulationID) WHERE st.TeamID = ?
  `).bind(teamId).first<SimulationRecord>()
}

export const simulations = new Hono<AuthEnv>()

simulations.get('/simulations', async (c) => {
  const professorId = c.get('account').userId
  const { results } = await c.env.DB.prepare(`
    SELECT s.SimulationID, s.SimulationName, s.TeamCount, s.RoundCount, s.CreatedAt, s.Status,
      COUNT(st.TeamID) AS CreatedTeams
    FROM Simulation s LEFT JOIN SimulationTeam st USING (SimulationID)
    WHERE s.ProfessorUserID = ?
    GROUP BY s.SimulationID
    ORDER BY s.Status = 'active' DESC, s.CreatedAt DESC, s.SimulationID DESC
  `).bind(professorId).all()
  return c.json({ simulations: results })
})

simulations.post('/simulations', bodyLimit({ maxSize: 4096 }), async (c) => {
  if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json') {
    return c.json({ error: 'Expected JSON.' }, 415)
  }
  const input = object(await c.req.json<unknown>().catch(() => null))
  const name = text(input.name, 100)
  const teamCount = integer(input.teamCount, 5, 5)
  const roundCount = integer(input.roundCount, 2, 7)
  if (!name || teamCount === null || roundCount === null) {
    return c.json({ error: 'Enter a simulation name, exactly 5 teams, and 2 to 7 rounds.' }, 400)
  }
  const simulation = await c.env.DB.prepare(`
    INSERT INTO Simulation (ProfessorUserID, SimulationName, TeamCount, RoundCount, CreatedAt)
    VALUES (?, ?, ?, ?, ?) RETURNING SimulationID, SimulationName, TeamCount, RoundCount, CreatedAt, Status
  `).bind(c.get('account').userId, name, teamCount, roundCount, new Date().toISOString()).first<SimulationRecord>()
  return c.json({ simulation }, 201)
})

simulations.get('/simulations/:simulationId', async (c) => {
  const simulationId = positiveId(c.req.param('simulationId'))
  if (simulationId === null) return c.json({ error: 'Choose a valid simulation.' }, 400)
  const simulation = await ownedSimulation(c.env.DB, c.get('account').userId, simulationId)
  if (!simulation) return c.json({ error: 'Simulation not found.' }, 404)
  const [teams, accounts] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT t.TeamID, t.TeamName, st.FirmNumber, st.SimulationID
      FROM SimulationTeam st JOIN Team t USING (TeamID)
      WHERE st.SimulationID = ? ORDER BY st.FirmNumber, t.TeamName, t.TeamID`).bind(simulationId),
    c.env.DB.prepare(`SELECT u.UserID, u.Name, u.Email, u.TeamID FROM User u
      JOIN SimulationTeam st USING (TeamID)
      WHERE st.SimulationID = ? AND u.Role = 'student' ORDER BY st.FirmNumber, u.Name, u.UserID`).bind(simulationId),
  ])
  return c.json({ simulation, teams: teams.results, accounts: accounts.results })
})

simulations.patch('/simulations/:simulationId', bodyLimit({ maxSize: 4096 }), async (c) => {
  const simulationId = positiveId(c.req.param('simulationId'))
  if (simulationId === null) return c.json({ error: 'Choose a valid simulation.' }, 400)
  if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json') {
    return c.json({ error: 'Expected JSON.' }, 415)
  }
  const current = await ownedSimulation(c.env.DB, c.get('account').userId, simulationId)
  if (!current) return c.json({ error: 'Simulation not found.' }, 404)
  const input = object(await c.req.json<unknown>().catch(() => null))
  const name = input.name === undefined ? current.SimulationName : text(input.name, 100)
  const status = input.status === undefined ? current.Status
    : input.status === 'active' || input.status === 'archived' ? input.status : null
  if (!name || !status) return c.json({ error: 'Enter a simulation name and valid status.' }, 400)
  await c.env.DB.prepare(`UPDATE Simulation SET SimulationName = ?, Status = ?
    WHERE SimulationID = ? AND ProfessorUserID = ?`).bind(name, status, simulationId, c.get('account').userId).run()
  return c.json({ simulation: { ...current, SimulationName: name, Status: status } })
})

simulations.post('/simulations/:simulationId/teams', bodyLimit({ maxSize: 4096 }), async (c) => {
  const simulationId = positiveId(c.req.param('simulationId'))
  if (simulationId === null) return c.json({ error: 'Choose a valid simulation.' }, 400)
  if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json') {
    return c.json({ error: 'Expected JSON.' }, 415)
  }
  const simulation = await ownedSimulation(c.env.DB, c.get('account').userId, simulationId)
  if (!simulation) return c.json({ error: 'Simulation not found.' }, 404)
  if (simulation.Status !== 'active') return c.json({ error: 'Archived simulations cannot be changed.' }, 409)
  const input = object(await c.req.json<unknown>().catch(() => null))
  const teamName = text(input.teamName, 100)
  const firmNumber = integer(input.firmNumber, 1, 5)
  const accountName = text(input.accountName, 100)
  const accountEmail = email(input.email)
  const accountPassword = password(input.password)
  if (!teamName || firmNumber === null || !accountName || !accountEmail || !accountPassword) {
    return c.json({ error: 'Enter a team name, firm number, student name, valid email, and password of at least 12 characters.' }, 400)
  }
  const count = await c.env.DB.prepare('SELECT COUNT(*) AS count FROM SimulationTeam WHERE SimulationID = ?')
    .bind(simulationId).first<number>('count')
  if ((count ?? 0) >= simulation.TeamCount) return c.json({ error: 'This simulation already has its configured number of teams.' }, 409)
  const duplicate = await c.env.DB.prepare('SELECT 1 FROM User WHERE Email = ? COLLATE NOCASE').bind(accountEmail).first()
  if (duplicate) return c.json({ error: 'An account with that email already exists.' }, 409)
  const teamId = randomId()
  const passwordHash = await hashPassword(accountPassword)
  try {
    const [, , account] = await c.env.DB.batch([
      c.env.DB.prepare(`INSERT INTO Team (TeamID, TeamName, FirmNumber)
        VALUES (?, ?, NULL)`).bind(teamId, teamName),
      c.env.DB.prepare(`UPDATE SimulationTeam SET SimulationID = ?, FirmNumber = ? WHERE TeamID = ?`)
        .bind(simulationId, firmNumber, teamId),
      c.env.DB.prepare(`INSERT INTO User (Email, PasswordHash, Name, Role, TeamID)
        VALUES (?, ?, ?, 'student', ?) RETURNING UserID, Email, Name, TeamID`)
        .bind(accountEmail, passwordHash, accountName, teamId),
    ])
    const team: TeamRecord = { TeamID: teamId, TeamName: teamName, FirmNumber: firmNumber, SimulationID: simulationId }
    return c.json({ team, account: account.results[0] }, 201)
  } catch {
    return c.json({ error: 'That firm, email, or generated team identifier is already in use.' }, 409)
  }
})

simulations.post('/simulations/:simulationId/teams/:teamId/accounts', bodyLimit({ maxSize: 4096 }), async (c) => {
  const simulationId = positiveId(c.req.param('simulationId'))
  const teamId = positiveId(c.req.param('teamId'))
  if (simulationId === null || teamId === null) return c.json({ error: 'Choose a valid simulation and team.' }, 400)
  const simulation = await ownedSimulation(c.env.DB, c.get('account').userId, simulationId)
  if (!simulation) return c.json({ error: 'Simulation not found.' }, 404)
  if (simulation.Status !== 'active') return c.json({ error: 'Archived simulations cannot be changed.' }, 409)
  const team = await c.env.DB.prepare('SELECT TeamID FROM SimulationTeam WHERE TeamID = ? AND SimulationID = ?')
    .bind(teamId, simulationId).first()
  if (!team) return c.json({ error: 'Team not found.' }, 404)
  const input = object(await c.req.json<unknown>().catch(() => null))
  const accountName = text(input.name, 100)
  const accountEmail = email(input.email)
  const accountPassword = password(input.password)
  if (!accountName || !accountEmail || !accountPassword) {
    return c.json({ error: 'Enter a student name, valid email, and password of at least 12 characters.' }, 400)
  }
  const passwordHash = await hashPassword(accountPassword)
  try {
    const account = await c.env.DB.prepare(`INSERT INTO User (Email, PasswordHash, Name, Role, TeamID)
      VALUES (?, ?, ?, 'student', ?) RETURNING UserID, Email, Name, TeamID`)
      .bind(accountEmail, passwordHash, accountName, teamId).first()
    return c.json({ account }, 201)
  } catch {
    return c.json({ error: 'An account with that email already exists.' }, 409)
  }
})

simulations.post('/simulations/:simulationId/users/:userId/password', bodyLimit({ maxSize: 4096 }), async (c) => {
  const simulationId = positiveId(c.req.param('simulationId'))
  const userId = positiveId(c.req.param('userId'))
  if (simulationId === null || userId === null) return c.json({ error: 'Choose a valid simulation and account.' }, 400)
  const simulation = await ownedSimulation(c.env.DB, c.get('account').userId, simulationId)
  if (!simulation) return c.json({ error: 'Simulation not found.' }, 404)
  if (simulation.Status !== 'active') return c.json({ error: 'Archived simulations cannot be changed.' }, 409)
  const input = object(await c.req.json<unknown>().catch(() => null))
  const nextPassword = password(input.password)
  if (!nextPassword) return c.json({ error: 'Enter a password of at least 12 characters.' }, 400)
  const passwordHash = await hashPassword(nextPassword)
  const [updated] = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE User SET PasswordHash = ? WHERE UserID = ? AND Role = 'student'
      AND TeamID IN (SELECT TeamID FROM SimulationTeam WHERE SimulationID = ?)`)
      .bind(passwordHash, userId, simulationId),
    c.env.DB.prepare(`DELETE FROM AuthSession WHERE UserID = ? AND EXISTS (
      SELECT 1 FROM User u JOIN SimulationTeam st USING (TeamID)
      WHERE u.UserID = ? AND u.Role = 'student' AND st.SimulationID = ?
    )`).bind(userId, userId, simulationId),
  ])
  if (updated.meta.changes !== 1) return c.json({ error: 'Student account not found.' }, 404)
  return c.body(null, 204)
})
