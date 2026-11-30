import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../../src/App'

afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
it('requires confirmation and shows success only in the local presentation environment', async () => {
  let hasResults = true
  const request = vi.fn(async (url: string) => {
    if (url === '/api/auth/session') return Response.json({ account: { userId: 1, name: 'Professor', role: 'professor', teamId: null, teamName: null }, expiresAt: Math.floor(Date.now() / 1000) + 3600 })
    if (url === '/api/professor/submissions') return Response.json({ submissions: [] })
    if (url.startsWith('/api/professor/rfi/')) return Response.json({ teams: [] })
    if (url === '/api/professor/leaderboard/2' && hasResults) return Response.json({ round: 2, teams: [
      { teamId: 1, teamName: 'Team 1', firmNumber: 1, netIncome: 1, operatingProfit: 1, foodSales: 1, beverageSales: 1 },
    ] })
    if (url.startsWith('/api/professor/leaderboard/')) return new Response(null, { status: 404 })
    if (url === '/api/professor/presentation/status') return Response.json({ available: true })
    if (url === '/api/professor/presentation/reset') {
      hasResults = false
      return Response.json({ status: 'ok' })
    }
    throw new Error('Unexpected request')
  })
  vi.stubGlobal('fetch', request)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  render(<MemoryRouter initialEntries={['/professor/home']}><App /></MemoryRouter>)
  await waitFor(() => expect(request).toHaveBeenCalledWith('/api/professor/presentation/status', expect.anything()), { timeout: 10000 })
  const button = await screen.findByRole('button', { name: 'Reset Presentation' }, { timeout: 10000 })
  const leaderboard = screen.getByRole('region', { name: 'Team Leaderboard' })
  expect(await within(leaderboard).findByRole('table', { name: 'Quarter 2 team leaderboard' }, { timeout: 10000 })).toBeVisible()
  await userEvent.click(button)
  expect(request).not.toHaveBeenCalledWith('/api/professor/presentation/reset', expect.anything())
  await userEvent.click(button)
  await waitFor(() => expect(screen.getByText(/Presentation reset/)).toBeVisible(), { timeout: 10000 })
  expect(await within(leaderboard).findByText('Results for Quarter 1 have not been released yet.', {}, { timeout: 10000 })).toBeVisible()
  expect(confirm).toHaveBeenCalledTimes(2)
})
