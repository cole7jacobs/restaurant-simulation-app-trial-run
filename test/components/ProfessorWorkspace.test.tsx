import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../../src/App'

function LocationProbe() {
  const { pathname, search, hash } = useLocation()
  return <output data-testid="location">{pathname + search + hash}</output>
}

function renderProfessor(path = '/professor/home') {
  const fetchMock = vi.fn(async (url: string) => {
    if (url === '/api/auth/session') return Response.json({ account: { userId: 1, name: 'Professor', role: 'professor', teamId: null, teamName: null }, expiresAt: Math.floor(Date.now() / 1000) + 3600 })
    if (url === '/api/professor/submissions') return Response.json({ submissions: [] })
    if (url.startsWith('/api/professor/rfi/')) return Response.json({ teams: [] })
    if (url === '/api/professor/leaderboard/1') return Response.json({ round: 1, teams: [
      { teamId: 1, teamName: 'Bistro', firmNumber: 1, netIncome: 100, operatingProfit: 90, foodSales: 300, beverageSales: 50 },
    ] })
    if (url.startsWith('/api/professor/leaderboard/')) return new Response(null, { status: 404 })
    if (url === '/api/professor/presentation/status') return new Response(null, { status: 404 })
    throw new Error('Unexpected request: ' + url)
  })
  vi.stubGlobal('fetch', fetchMock)
  render(<MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <App /><LocationProbe />
  </MemoryRouter>)
}

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

it('shows professor tools and released rankings together as tiles', async () => {
  renderProfessor()
  expect(await screen.findByRole('heading', { name: 'Professor Dashboard', level: 1 })).toBeVisible()
  for (const name of ['Team Submissions', 'RFI Generation', 'FR.LST Import', 'Team Leaderboard']) {
    expect(screen.getByRole('region', { name })).toHaveClass('professor-tile')
  }
  const leaderboard = screen.getByRole('region', { name: 'Team Leaderboard' })
  expect(await within(leaderboard).findByRole('table', { name: 'Quarter 1 team leaderboard' }, { timeout: 10000 })).toHaveTextContent('Bistro')
  expect(within(leaderboard).getByLabelText('Ranking metric')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Open navigation menu' })).not.toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Professor navigation' })).not.toBeInTheDocument()
})

it('keeps older professor section URLs working', async () => {
  renderProfessor('/professor/import?source=link')
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/professor/home?source=link#import'))
  expect(screen.getByRole('heading', { name: 'FR.LST Import' })).toBeVisible()
})
