import { Hono } from 'hono'
import type { AuthEnv } from './auth'
import { importRounds, type LeaderboardTeam as Row } from '../shared/results'
import { ownedSimulation } from './simulations'

export const leaderboard = new Hono<AuthEnv>()


leaderboard.get('/:round', async (c) => {
  const raw = c.req.param('round')
  const round = Number(raw)
  if (!/^[1-7]$/.test(raw) || !importRounds.includes(round)) return c.json({ error: 'Choose a round from Q1 through Q7.' }, 400)
  const account = c.get('account')
  let simulationId = account.simulationId
  if (account.role === 'professor') {
    const requested = Number(c.req.query('simulationId'))
    const simulation = Number.isSafeInteger(requested) && requested > 0
      ? await ownedSimulation(c.env.DB, account.userId, requested) : null
    if (!simulation) return c.json({ error: 'Simulation not found.' }, 404)
    if (round > simulation.RoundCount) return c.json({ error: 'That round is not part of this simulation.' }, 400)
    simulationId = requested
  }
  if (simulationId === null) return c.json({ error: 'Simulation not found.' }, 404)
  // Use the import's firm-to-team mapping, the same source used by student results.
  // A single read prevents a reset/import from producing a mixed set of firms.
  const { results } = await c.env.DB.prepare(`
    SELECT t.TeamID AS teamId, t.TeamName AS teamName, json_extract(mapping.value, '$[0]') AS firmNumber,
      m.NetIncome AS netIncome, m.OperatingProfit AS operatingProfit,
      m.FoodSales AS foodSales, m.BeverageSales AS beverageSales
    FROM SimulationResultImportScoped imported, json_each(imported.TeamMapping) mapping
    JOIN Team t ON t.TeamID = json_extract(mapping.value, '$[1]')
    JOIN SimulationTeam st ON st.TeamID = t.TeamID AND st.SimulationID = imported.SimulationID
    JOIN TeamMetrics m ON m.TeamID = t.TeamID AND m.RoundNumber = imported.RoundNumber
    WHERE imported.SimulationID = ? AND imported.RoundNumber = ?
      AND json_array_length(imported.TeamMapping) = 5
  `).bind(simulationId, round).all<Row>()
  const firmNumbers = new Set(results.map((row) => row.firmNumber))
  const teams = new Set(results.map((row) => row.teamId))
  if (results.length !== 5 || teams.size !== 5 || firmNumbers.size !== 5 ||
      ![1, 2, 3, 4, 5].every((firm) => firmNumbers.has(firm)) ||
      (account.role === 'student' && !teams.has(account.teamId!))) {
    return c.json({ error: 'Results for this quarter have not been released yet.' }, 404)
  }
  return c.json({ round, teams: results })
})
