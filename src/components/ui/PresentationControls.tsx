import { useState } from 'react'
import { navigateToPresentationRole } from '../../lib/presentation-navigation'
import { Button } from './Button'

export function PresentationControls({ role }: { role: 'student' | 'professor' }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const enabled = (() => { try { return sessionStorage.getItem('sampleslice:presentation-mode') === 'true' } catch { return false } })()
  if (!enabled) return null
  async function switchView() {
    const next = role === 'student' ? 'professor' : 'student'
    setBusy(true); setMessage('')
    try {
      const response = await fetch(`/api/presentation/enter/${next}`, { method: 'POST', headers: { 'Content-Type': 'application/json' } })
      if (!response.ok) throw new Error()
      // The server creates the session for the other presentation identity.
      // Reload so AuthProvider rehydrates that new role before rendering guards.
      navigateToPresentationRole(next)
    } catch { setMessage('Switch View is available only in the dedicated presentation environment.') }
    finally { setBusy(false) }
  }
  return <div className="flex items-center gap-2"><Button size="sm" variant="outlined" disabled={busy} onClick={() => void switchView()}>Switch View</Button>{message && <span role="alert" className="sr-only">{message}</span>}</div>
}
