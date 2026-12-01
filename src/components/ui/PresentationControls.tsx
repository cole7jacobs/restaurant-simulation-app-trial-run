import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button'

export function PresentationControls({ role }: { role: 'student' | 'professor' }) {
  const navigate = useNavigate()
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
      navigate(`/${next}/home`, { replace: true })
    } catch { setMessage('Switch View is available only in the dedicated presentation environment.') }
    finally { setBusy(false) }
  }
  return <div className="flex items-center gap-2"><Button size="sm" variant="outlined" disabled={busy} onClick={() => void switchView()}>Switch View</Button>{message && <span role="alert" className="sr-only">{message}</span>}</div>
}
