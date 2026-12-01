// @vitest-environment node
import { Miniflare } from 'miniflare'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { unstable_splitSqlQuery } from 'wrangler'
import app from '../../worker/index'

const migrations = import.meta.glob<string>('../../db/migrations/*.sql', { eager: true, query: '?raw', import: 'default' })
const origin = 'https://restaurant.example'
const accessCode = 'instructor-test-code'
const password = 'Professor-Test-Password-27'
let runtime: Miniflare
let db: Awaited<ReturnType<Miniflare['getD1Database']>>

function request(path: string, init: RequestInit = {}) {
  return app.fetch(new Request(`${origin}/api${path}`, {
    ...init, headers: { Origin: origin, ...init.headers },
  }), { DB: db, INSTRUCTOR_ACCESS_CODE: accessCode } as never)
}
async function register(email: string, code = accessCode) {
  return request('/auth/register-professor', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: email.split('@')[0], email, password, confirmPassword: password, accessCode: code }) })
}
async function login(email: string, secret = password) {
  const response = await request('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: secret }) })
  return { response, cookie: response.headers.get('Set-Cookie')?.split(';')[0] ?? '' }
}
function authorized(path: string, cookie: string, init: RequestInit = {}) {
  return request(path, { ...init, headers: { Cookie: cookie, ...init.headers } })
}

beforeAll(async () => {
  runtime = new Miniflare({ modules: true, script: 'export default {fetch:()=>new Response(null)}', d1Databases: ['DB'], d1Persist: false })
  db = await runtime.getD1Database('DB')
  for (const name of Object.keys(migrations).sort()) {
    await db.batch(unstable_splitSqlQuery(migrations[name]).map((sql) => db.prepare(sql)))
  }
}, 15000)
afterAll(async () => { await runtime?.dispose() })

describe('professor registration and simulation ownership', () => {
  it('requires the configured instructor code and rejects duplicate professor emails', async () => {
    expect((await register('owner@example.invalid', 'wrong')).status).toBe(403)
    const created = await register('owner@example.invalid')
    expect(created.status).toBe(201)
    expect(await created.json()).toMatchObject({ account: { role: 'professor', teamId: null } })
    expect((await register('OWNER@example.invalid')).status).toBe(409)
    expect((await login('owner@example.invalid', 'wrong')).response.status).toBe(401)
    expect((await login('owner@example.invalid')).response.status).toBe(200)
  })

  it('isolates simulations, teams, accounts, decisions, RFI, results, and leaderboard data', async () => {
    expect((await register('other-professor@example.invalid')).status).toBe(201)
    const owner = (await login('owner@example.invalid')).cookie
    const outsider = (await login('other-professor@example.invalid')).cookie
    const create = (cookie: string, name: string) => authorized('/professor/simulations', cookie, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, teamCount: 1, roundCount: 3 }),
    })
    const firstResponse = await create(owner, 'Owner Course')
    const secondResponse = await create(outsider, 'Other Course')
    expect(firstResponse.status).toBe(201); expect(secondResponse.status).toBe(201)
    const first = (await firstResponse.json()).simulation.SimulationID as number
    const second = (await secondResponse.json()).simulation.SimulationID as number
    expect((await authorized(`/professor/simulations/${first}`, outsider)).status).toBe(404)

    const createTeam = (simulationId: number, cookie: string, email: string) => authorized(`/professor/simulations/${simulationId}/teams`, cookie, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamName: `Team ${simulationId}`, firmNumber: 1, accountName: 'Student', email, password: 'Student-Test-Password-27' }),
    })
    const teamResponse = await createTeam(first, owner, 'student-one@example.invalid')
    expect(teamResponse.status).toBe(201)
    const team = (await teamResponse.json()).team as { TeamID: number }
    expect((await createTeam(second, outsider, 'student-two@example.invalid')).status).toBe(201)
    expect((await createTeam(first, outsider, 'stolen@example.invalid')).status).toBe(404)

    const studentLogin = await login('student-one@example.invalid', 'Student-Test-Password-27')
    expect(studentLogin.response.status).toBe(200)
    expect(await studentLogin.response.json()).toMatchObject({ account: { teamId: team.TeamID, simulationId: first, simulationName: 'Owner Course', roundCount: 3 } })
    let student = studentLogin.cookie
    expect((await authorized('/student/decisions/4', student)).status).toBe(404)
    expect((await authorized(`/student/team/${team.TeamID + 1}`, student)).status).toBe(403)

    const studentUserId = await db.prepare("SELECT UserID FROM User WHERE Email = 'student-one@example.invalid'").first<number>('UserID')
    const resetPath = `/professor/simulations/${first}/users/${studentUserId}/password`
    const resetBody = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'Changed-Student-Password-27' }) }
    expect((await authorized(resetPath, outsider, resetBody)).status).toBe(404)
    expect((await authorized(resetPath, owner, resetBody)).status).toBe(204)
    expect((await authorized('/student/team', student)).status).toBe(401)
    expect((await login('student-one@example.invalid', 'Student-Test-Password-27')).response.status).toBe(401)
    const changedLogin = await login('student-one@example.invalid', 'Changed-Student-Password-27')
    expect(changedLogin.response.status).toBe(200); student = changedLogin.cookie

    const wrongOwnerUpload = new FormData()
    wrongOwnerUpload.set('file', new Blob(['invalid']), 'FR.LST')
    expect((await authorized(`/professor/import/1/preview?simulationId=${first}`, outsider,
      { method: 'POST', body: wrongOwnerUpload })).status).toBe(404)

    await db.batch([
      db.prepare("INSERT INTO TeamDecision (TeamID, RoundNumber, SubmittedAt) VALUES (?, 2, 'submitted')").bind(team.TeamID),
      db.prepare(`INSERT INTO SimulationResultImportScoped (SimulationID, RoundNumber, FileHash, TeamMapping, ImportedAt, WriteID)
        VALUES (?, 1, 'hash', ?, 'now', 'write')`).bind(first, JSON.stringify([[1, team.TeamID]])),
      db.prepare(`INSERT INTO TeamMetrics (TeamID, RoundNumber, FoodSales, BeverageSales, FoodCost, BeverageCost,
        OperatingProfit, NetIncome, FoodOrders, AvgDailyCustomerCount) VALUES (?, 1, 1, 2, 0, 0, 3, 4, 5, 6)`).bind(team.TeamID),
    ])
    const ownerRoster = await authorized(`/professor/rfi/2?simulationId=${first}`, owner)
    expect(await ownerRoster.json()).toMatchObject({ teams: [{ TeamID: team.TeamID }] })
    expect((await authorized(`/professor/rfi/2?simulationId=${first}`, outsider)).status).toBe(404)
    expect((await authorized(`/professor/leaderboard/1?simulationId=${first}`, outsider)).status).toBe(404)
    // Incomplete five-firm imports are deliberately not published as rankings.
    expect((await authorized(`/professor/leaderboard/1?simulationId=${first}`, owner)).status).toBe(404)
  })
})
