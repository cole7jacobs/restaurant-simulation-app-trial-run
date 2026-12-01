import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { navigateToPresentationRole } from '../../src/lib/presentation-navigation'
import { PresentationLandingPage } from '../../src/routes/PresentationLandingPage'

vi.mock('../../src/lib/presentation-navigation', () => ({
  navigateToPresentationRole: vi.fn(),
}))

afterEach(() => {
  sessionStorage.clear()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

it.each([
  ['student', 'Enter Student View'],
  ['professor', 'Enter Professor View'],
] as const)('enters the %s presentation view with a fresh server session', async (role, buttonName) => {
  const fetchMock = vi.fn(async () => Response.json({ role }))
  vi.stubGlobal('fetch', fetchMock)
  render(<MemoryRouter initialEntries={['/presentation']}><PresentationLandingPage /></MemoryRouter>)

  fireEvent.click(screen.getByRole('button', { name: buttonName }))
  await waitFor(() => expect(navigateToPresentationRole).toHaveBeenCalledWith(role))
  expect(fetchMock).toHaveBeenCalledWith(`/api/presentation/enter/${role}`, expect.objectContaining({ method: 'POST' }))
  expect(sessionStorage.getItem('sampleslice:presentation-mode')).toBe('true')
})
