import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useAuth } from '../../context/AuthContext'
import { useProfessorSimulation } from '../../context/SimulationContext'

type Team = { TeamID: number; TeamName: string; FirmNumber: number; SimulationID: number }
type Student = { UserID: number; Name: string; Email: string; TeamID: number }

async function jsonRequest(path: string, method: string, body: unknown) {
  const response = await fetch(`/api/professor${path}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error ?? 'Unable to save this change.')
  return result
}

export function SimulationManagement() {
  const { expire } = useAuth()
  const { simulations, selected, loading, error, select, refresh } = useProfessorSimulation()
  const [teams, setTeams] = useState<Team[]>([])
  const [accounts, setAccounts] = useState<Student[]>([])
  const [detailError, setDetailError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function loadDetails() {
    if (!selected) { setTeams([]); setAccounts([]); return }
    setDetailError('')
    try {
      const response = await fetch(`/api/professor/simulations/${selected.SimulationID}`, { cache: 'no-store' })
      if (response.status === 401) { expire(); return }
      if (!response.ok) throw new Error()
      const data: { teams: Team[]; accounts: Student[] } = await response.json()
      setTeams(data.teams); setAccounts(data.accounts)
    } catch { setDetailError('Unable to load simulation teams and accounts.') }
  }
  useEffect(() => { void loadDetails() }, [selected?.SimulationID]) // eslint-disable-line react-hooks/exhaustive-deps

  async function createSimulation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage(''); setDetailError('')
    const fields = new FormData(event.currentTarget)
    try {
      const result = await jsonRequest('/simulations', 'POST', {
        name: fields.get('name'), teamCount: Number(fields.get('teamCount')), roundCount: Number(fields.get('roundCount')),
      })
      event.currentTarget.reset(); await refresh(); select(result.simulation.SimulationID)
      setMessage('Simulation created. Add its teams and student accounts below.')
    } catch (failure) { setDetailError(failure instanceof Error ? failure.message : 'Unable to create simulation.') }
    finally { setBusy(false) }
  }

  async function createTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return
    setBusy(true); setMessage(''); setDetailError('')
    const fields = new FormData(event.currentTarget)
    try {
      await jsonRequest(`/simulations/${selected.SimulationID}/teams`, 'POST', {
        teamName: fields.get('teamName'), firmNumber: Number(fields.get('firmNumber')),
        accountName: fields.get('accountName'), email: fields.get('email'), password: fields.get('password'),
      })
      event.currentTarget.reset(); await Promise.all([loadDetails(), refresh()])
      setMessage('Team and student account created. The password is not stored or displayed by SampleSlice.')
    } catch (failure) { setDetailError(failure instanceof Error ? failure.message : 'Unable to create team.') }
    finally { setBusy(false) }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>, userId: number) {
    event.preventDefault(); if (!selected) return
    const form = event.currentTarget; const fields = new FormData(form)
    setBusy(true); setMessage(''); setDetailError('')
    try {
      await jsonRequest(`/simulations/${selected.SimulationID}/users/${userId}/password`, 'POST', { password: fields.get('password') })
      form.reset(); setMessage('Password changed. Existing sessions for that student account were revoked.')
    } catch (failure) { setDetailError(failure instanceof Error ? failure.message : 'Unable to change password.') }
    finally { setBusy(false) }
  }

  async function createAccount(event: FormEvent<HTMLFormElement>, teamId: number) {
    event.preventDefault(); if (!selected) return
    const form = event.currentTarget; const fields = new FormData(form)
    setBusy(true); setMessage(''); setDetailError('')
    try {
      await jsonRequest(`/simulations/${selected.SimulationID}/teams/${teamId}/accounts`, 'POST', {
        name: fields.get('name'), email: fields.get('email'), password: fields.get('password'),
      })
      form.reset(); await loadDetails()
      setMessage('Student account added. Its password is not stored or displayed by SampleSlice.')
    } catch (failure) { setDetailError(failure instanceof Error ? failure.message : 'Unable to add account.') }
    finally { setBusy(false) }
  }

  async function toggleStatus() {
    if (!selected) return
    setBusy(true); setMessage(''); setDetailError('')
    try {
      await jsonRequest(`/simulations/${selected.SimulationID}`, 'PATCH', {
        status: selected.Status === 'active' ? 'archived' : 'active',
      })
      await refresh(); setMessage(selected.Status === 'active' ? 'Simulation archived.' : 'Simulation restored.')
    } catch (failure) { setDetailError(failure instanceof Error ? failure.message : 'Unable to update simulation.') }
    finally { setBusy(false) }
  }

  return <div className="space-y-4">
    <Card>
      <h2 className="mb-3 font-heading text-xl font-extrabold">My Simulations</h2>
      {loading ? <p role="status">Loading simulations…</p> : error ? <p role="alert">{error}</p>
        : simulations.length === 0 ? <p>No simulations yet. Create your first course or section below.</p>
          : <ul className="grid gap-2 sm:grid-cols-2">{simulations.map((simulation) => <li key={simulation.SimulationID}>
            <Button variant={selected?.SimulationID === simulation.SimulationID ? 'primary' : 'outlined'}
              className="w-full" onClick={() => select(simulation.SimulationID)}>
              {simulation.SimulationName} · {simulation.CreatedTeams}/{simulation.TeamCount} teams
            </Button>
          </li>)}</ul>}
    </Card>
    <Card>
      <h2 className="mb-3 font-heading text-xl font-extrabold">Create Simulation</h2>
      <form className="grid gap-3 sm:grid-cols-3" onSubmit={createSimulation}>
        <Field name="name" label="Simulation name" placeholder="ISDS 4125 - Spring 2027" />
        <Field name="teamCount" label="Number of teams (legacy format requires 5)" type="number" min="5" max="5" defaultValue="5" />
        <Field name="roundCount" label="Number of rounds" type="number" min="2" max="7" defaultValue="7" />
        <Button disabled={busy} type="submit">Create simulation</Button>
      </form>
    </Card>
    {selected && <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-heading text-xl font-extrabold">{selected.SimulationName}</h2>
          <p className="text-sm">{selected.Status} · Q1–Q{selected.RoundCount} · {teams.length}/{selected.TeamCount} teams</p></div>
        <Button disabled={busy} variant="outlined" onClick={() => void toggleStatus()}>{selected.Status === 'active' ? 'Archive' : 'Restore'}</Button>
      </div>
      {selected.Status === 'active' && teams.length < selected.TeamCount && <form className="mb-6 grid gap-3 sm:grid-cols-2" onSubmit={createTeam}>
        <Field name="teamName" label="Team name" />
        <Field name="firmNumber" label="Firm number" type="number" min="1" max="5" />
        <Field name="accountName" label="Student/team account name" />
        <Field name="email" label="Login email" type="email" autoComplete="off" />
        <Field name="password" label="Initial password (12+ characters)" type="password" minLength={12} autoComplete="new-password" />
        <Button disabled={busy} type="submit">Create team and account</Button>
      </form>}
      {detailError && <p className="mb-3 font-medium" role="alert">{detailError}</p>}
      {message && <p className="mb-3 font-medium" role="status">{message}</p>}
      {teams.length === 0 ? <p>No teams have been created.</p> : <div className="space-y-3">{teams.map((team) => <div key={team.TeamID} className="rounded border border-deep-green/20 p-3 dark:border-card/20">
        <h3 className="font-semibold">Firm {team.FirmNumber} · {team.TeamName}</h3>
        {accounts.filter((account) => account.TeamID === team.TeamID).map((account) => <div key={account.UserID} className="mt-2 flex flex-wrap items-end justify-between gap-3 text-sm">
          <span>{account.Name} · {account.Email}</span>
          {selected.Status === 'active' && <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void resetPassword(event, account.UserID)}>
            <Field name="password" label="New password" type="password" minLength={12} autoComplete="new-password" compact />
            <Button disabled={busy} size="sm" variant="outlined" type="submit">Change password</Button>
          </form>}
        </div>)}
        {selected.Status === 'active' && <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Add another student account</summary>
          <form className="mt-2 grid gap-2 sm:grid-cols-3" onSubmit={(event) => void createAccount(event, team.TeamID)}>
            <Field name="name" label="Name" compact />
            <Field name="email" label="Email" type="email" autoComplete="off" compact />
            <Field name="password" label="Initial password" type="password" minLength={12} autoComplete="new-password" compact />
            <Button disabled={busy} size="sm" type="submit">Add account</Button>
          </form>
        </details>}
      </div>)}</div>}
    </Card>}
  </div>
}

function Field({ name, label, type = 'text', min, max, minLength, defaultValue, placeholder, autoComplete, compact = false }: {
  name: string; label: string; type?: string; min?: string; max?: string; minLength?: number; defaultValue?: string;
  placeholder?: string; autoComplete?: string; compact?: boolean
}) {
  return <label className={`grid gap-1 text-sm font-medium ${compact ? '' : 'w-full'}`}>{label}
    <input name={name} type={type} min={min} max={max} minLength={minLength} defaultValue={defaultValue} placeholder={placeholder}
      autoComplete={autoComplete} required maxLength={256} className="min-h-11 rounded border border-deep-green/30 bg-card px-3 py-2 dark:bg-dark-bg" />
  </label>
}
