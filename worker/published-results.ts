import { Hono } from 'hono'
import type { AuthEnv } from './auth'
import { metricFields, type TeamResults, type StudentMenuResult } from '../shared/results'

export const published = new Hono<AuthEnv>()
published.all('/api/public/published-results', async c => {
  c.header('Cache-Control', 'no-store')
  c.header('Vary', 'Origin')
  const origin = c.req.header('Origin')
  if (origin && origin !== new URL(c.req.url).origin) {
    if (origin !== 'https://restaurant-simulation-app-staging.sampleslice.workers.dev') return c.body(null, 403)
    c.header('Access-Control-Allow-Origin', origin)
  }
  if (c.req.method !== 'GET') return c.body(null, 405, { Allow: 'GET' })
  const mapping = `FROM SimulationResultImport i, json_each(i.TeamMapping) j
    JOIN Team t ON t.TeamID=json_extract(j.value,'$[1]')
    JOIN TeamMetrics m ON m.TeamID=t.TeamID AND m.RoundNumber=i.RoundNumber`
  const firm = "json_extract(j.value,'$[0]')"
  const db = c.env.DB
  const [totals, menus] = await db.batch<Record<string, string | number>>([
    db.prepare(`SELECT i.RoundNumber round, ${firm} firm, t.TeamID id, t.TeamName name,
      ${metricFields.map(key => 'm.' + key).join(',')} ${mapping}
      WHERE i.RoundNumber BETWEEN 1 AND 5 AND json_array_length(i.TeamMapping)=5 ORDER BY round, firm`),
    db.prepare(`SELECT i.RoundNumber round,r.ResultSlot,r.PrepLevel,r.CostOfGoodsSoldPct,r.OrdersSold,r.TotalSales,k.ItemName
      ${mapping} JOIN MenuItemResult r ON r.TeamID=t.TeamID AND r.RoundNumber=i.RoundNumber
      JOIN MenuItem k USING(MenuItemID) WHERE ${firm}=1 AND i.RoundNumber BETWEEN 1 AND 5 ORDER BY round,r.ResultSlot`)
  ])
  const rounds = []
  for (const round of [1,2,3,4,5]) {
    const rows = totals.results.filter(row => row.round === round)
    if (rows.length !== 5 || new Set(rows.map(row => row.id)).size !== 5 ||
        !rows.every((row,index) => row.firm === index+1)) continue
    const metrics = Object.fromEntries(metricFields.map(key => [key, rows[0][key]])) as TeamResults
    const menu = menus.results.filter(row => row.round === round).map(({round: _, ...row}) => ({...row, DecisionSlot:null})) as StudentMenuResult[]
    const teams = rows.map(row => ({teamId:row.firm, firmNumber:row.firm, teamName:row.name,
      netIncome:row.NetIncome, operatingProfit:row.OperatingProfit, foodSales:row.FoodSales, beverageSales:row.BeverageSales}))
    rounds.push({round, metrics, menu, teams})
  }
  return c.json({rounds})
})
