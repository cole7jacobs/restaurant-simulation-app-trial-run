import { useState } from 'react'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { usePageTitle } from '../components/ui/usePageTitle'
import { navigateToPresentationRole } from '../lib/presentation-navigation'

export function PresentationLandingPage() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'student' | 'professor' | null>(null)
  usePageTitle('Presentation Home')
  async function enter(role: 'student' | 'professor') {
    setBusy(role); setError('')
    try {
      const response = await fetch(`/api/presentation/enter/${role}`, { method: 'POST', headers: { 'Content-Type': 'application/json' } })
      if (!response.ok) throw new Error()
      sessionStorage.setItem('sampleslice:presentation-mode', 'true')
      // Rehydrate AuthProvider from the new server session instead of carrying
      // stale account state from the previous presentation identity.
      navigateToPresentationRole(role)
    } catch { setError('Presentation access is available only from the dedicated presentation environment.') }
    finally { setBusy(null) }
  }
  return <main className="min-h-screen bg-card px-4 py-12 dark:bg-dark-bg"><div className="mx-auto max-w-2xl space-y-6">
    <img src="/sample-slice-logo.png" alt="Sample Slice" className="mx-auto w-72 max-w-full dark:rounded-3xl dark:bg-card dark:p-4" />
    <h1 className="text-center font-heading text-4xl font-extrabold uppercase">Presentation Home</h1>
    <p className="text-center">Choose a preconfigured view for the Q1 → Q2 classroom demonstration.</p>
    {error && <p role="alert" className="text-center font-semibold">{error}</p>}
    <div className="grid gap-4 sm:grid-cols-2"><Card><h2 className="font-heading text-2xl font-extrabold">Student View</h2><p className="my-4">Enter the preconfigured student decisions, review, and results experience.</p><Button className="w-full" disabled={busy !== null} onClick={() => void enter('student')}>{busy === 'student' ? 'Opening…' : 'Enter Student View'}</Button></Card>
      <Card><h2 className="font-heading text-2xl font-extrabold">Professor View</h2><p className="my-4">Open submissions, RFI generation, FR.LST import, leaderboard, and reset tools.</p><Button className="w-full" disabled={busy !== null} onClick={() => void enter('professor')}>{busy === 'professor' ? 'Opening…' : 'Enter Professor View'}</Button></Card></div>
  </div></main>
}
