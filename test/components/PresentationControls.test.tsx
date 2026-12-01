import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PresentationControls } from '../../src/components/ui/PresentationControls'
import { navigateToPresentationRole } from '../../src/lib/presentation-navigation'

vi.mock('../../src/lib/presentation-navigation', () => ({
  navigateToPresentationRole: vi.fn(),
}))

beforeEach(() => sessionStorage.setItem('sampleslice:presentation-mode', 'true'))

afterEach(() => {
  sessionStorage.clear()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

it.each([
  ['student', 'professor'],
  ['professor', 'student'],
] as const)('switches from %s to %s only after the new session is established', async (currentRole, nextRole) => {
  const fetchMock = vi.fn(async () => Response.json({ role: nextRole }))
  vi.stubGlobal('fetch', fetchMock)
  render(<PresentationControls role={currentRole} />)

  fireEvent.click(screen.getByRole('button', { name: 'Switch View' }))

  await waitFor(() => expect(navigateToPresentationRole).toHaveBeenCalledWith(nextRole))
  expect(fetchMock).toHaveBeenCalledWith(`/api/presentation/enter/${nextRole}`, expect.objectContaining({ method: 'POST' }))
})
