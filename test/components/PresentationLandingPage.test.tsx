import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { PresentationLandingPage } from '../../src/routes/PresentationLandingPage'

afterEach(() => vi.unstubAllGlobals())

it('enters the requested presentation view and marks the session as presentation mode', async () => {
  const fetchMock = vi.fn(async () => Response.json({ role: 'student' }))
  vi.stubGlobal('fetch', fetchMock)
  render(<MemoryRouter initialEntries={['/presentation']}><Routes>
    <Route path="/presentation" element={<PresentationLandingPage />} />
    <Route path="/student/home" element={<p>Student destination</p>} />
  </Routes></MemoryRouter>)

  fireEvent.click(screen.getByRole('button', { name: 'Enter Student View' }))
  await waitFor(() => expect(screen.getByText('Student destination')).toBeVisible())
  expect(fetchMock).toHaveBeenCalledWith('/api/presentation/enter/student', expect.objectContaining({ method: 'POST' }))
  expect(sessionStorage.getItem('sampleslice:presentation-mode')).toBe('true')
  sessionStorage.clear()
})
