import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { usePageTitle } from '../components/ui/usePageTitle'
import { useAuth } from '../context/AuthContext'

export function ProfessorRegistrationPage() {
  const { session } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState(false)
  usePageTitle('Create professor account')
  if (session) return <Navigate to={`/${session.account.role}/home`} replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/auth/register-professor', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(fields)),
      })
      const result: { error?: string } = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error ?? 'Unable to create the account.')
      setCreated(true)
    } catch (failure) {
      setError(failure instanceof Error && !(failure instanceof TypeError)
        ? failure.message : 'Professor registration is temporarily unavailable.')
    } finally { setBusy(false) }
  }

  return <main className="min-h-screen bg-card px-4 py-12 dark:bg-dark-bg">
    <div className="mx-auto max-w-lg space-y-5">
      <Link className="text-sm font-semibold underline" to="/login">← Back to sign in</Link>
      <img src="/sample-slice-logo.png" alt="Sample Slice" className="mx-auto w-64 max-w-full dark:rounded-3xl dark:bg-card dark:p-4" />
      <h1 className="text-center font-heading text-3xl font-bold">Create Professor Account</h1>
      <Card>
        {created ? <div className="space-y-4" role="status">
          <p>Your professor account was created. You can now sign in and create a simulation.</p>
          <Button to="/login">Sign in</Button>
        </div> : <form className="space-y-4" onSubmit={submit}>
          {error && <p role="alert" className="font-medium">{error}</p>}
          <Field name="name" label="Name" autoComplete="name" />
          <Field name="email" label="Email" type="email" autoComplete="email" />
          <Field name="password" label="Password" type="password" autoComplete="new-password" minLength={12} />
          <Field name="confirmPassword" label="Confirm password" type="password" autoComplete="new-password" minLength={12} />
          <Field name="accessCode" label="Instructor access code" type="password" autoComplete="off" />
          <p className="text-sm">Passwords must contain at least 12 characters. The access code is provided by the SampleSlice administrator.</p>
          <Button className="w-full" disabled={busy} type="submit">{busy ? 'Creating account…' : 'Create account'}</Button>
        </form>}
      </Card>
    </div>
  </main>
}

function Field({ name, label, type = 'text', autoComplete, minLength }: {
  name: string; label: string; type?: string; autoComplete: string; minLength?: number
}) {
  return <label className="grid gap-1 text-sm font-medium">{label}
    <input className="min-h-11 rounded-xl border border-deep-green bg-card px-4 py-2.5 dark:border-card dark:bg-dark-bg"
      name={name} type={type} autoComplete={autoComplete} required maxLength={256} minLength={minLength} />
  </label>
}
