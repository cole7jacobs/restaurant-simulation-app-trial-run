import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Card } from '../components/ui/Card'
import { PageHeader } from '../components/ui/PageHeader'
import { MetricCard } from '../components/ui/MetricCard'
import { Button } from '../components/ui/Button'
import { useAuth, useProtectedData } from '../context/AuthContext'
import { useProfessorSimulation, simulationQuery } from '../context/SimulationContext'
import { SimulationManagement } from './professor/SimulationManagement'

export function StudentAccountHome({ demo = false }: { demo?: boolean }) {
  return demo ? <StudentHomeContent demo data={{ team: { TeamID: -1, TeamName: 'Demo Bistro', FirmNumber: 1 } }} /> : <StudentHomeLive />
}

function StudentHomeLive() {
  const { session } = useAuth()
  const { data, error } = useProtectedData<{ team: {
    TeamID: number
    TeamName: string
    FirmNumber: number | null
    SimulationName: string
    RoundCount: number
  } }>('/student/team')

  return <StudentHomeContent data={data} error={error} name={session?.account.name} />
}

function StudentHomeContent({ data, error, name, demo = false }: { data?: { team: { TeamID: number; TeamName: string; FirmNumber: number | null; SimulationName?: string; RoundCount?: number } }; error?: string; name?: string; demo?: boolean }) {
  const prefix = demo ? '/demo' : ''
  return (
    <div className="space-y-4">
      <PageHeader title="Welcome back" subtitle={demo ? 'Demo Bistro · Q5' : name} />

      {/* Team stat cards */}
      {data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <MetricCard label="Your team" value={data.team.TeamName} />
          {data.team.FirmNumber === null ? (
            <MetricCard label="Firm" value="—" subtext="Firm not assigned" />
          ) : (
            <MetricCard label="Firm" value={String(data.team.FirmNumber)} ticker />
          )}
          {data.team.SimulationName && <MetricCard label="Simulation" value={data.team.SimulationName} subtext={`Q1–Q${data.team.RoundCount}`} />}
        </div>
      ) : (
        <Card>
          <p role={error ? 'alert' : 'status'} className="font-body text-sm">{error ?? 'Loading team…'}</p>
        </Card>
      )}

      <Card>
        <h2 className="mb-3 font-heading text-xl font-extrabold">Decision sections</h2>
        <nav aria-label="Decision sections" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {[
            ['Menu selections', 'menu'],
            ['Staffing & Compensation', 'staffing'],
            ['Finance', 'finance'],
            ['Amenities & Upkeep', 'amenities'],
            ['Reports', 'reports'],
          ].map(([label, id]) => <Link key={id} className="underline" to={prefix + '/student/decisions#' + id}>{label}</Link>)}
        </nav>
      </Card>

      {/* Quick links */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="flex flex-col items-start gap-3">
          <div>
            <h2 className="font-heading text-lg font-extrabold text-deep-green dark:text-card">Enter decisions</h2>
            <p className="mt-1 font-body text-sm text-deep-green/75 dark:text-card/75">
              Set your menu, staffing and finance choices for a round.
            </p>
          </div>
          <Link to={prefix + "/student/decisions"}>
            <Button variant="primary">Enter decisions</Button>
          </Link>
        </Card>
        <Card className="flex flex-col items-start gap-3">
          <div>
            <h2 className="font-heading text-lg font-extrabold text-deep-green dark:text-card">View results</h2>
            <p className="mt-1 font-body text-sm text-deep-green/75 dark:text-card/75">
              See your imported results and charts by round.
            </p>
          </div>
          <Link to={prefix + "/student/results"}>
            <Button variant="outlined">View results</Button>
          </Link>
        </Card>
      </div>
    </div>
  )
}

type Submission = {
  TeamID: number
  TeamName: string
  FirmNumber: number | null
  RoundNumber: number | null
  SubmittedAt: string | null
}

export function ProfessorAccountPage({ title, teamOnly = false, demo = false }: { title: string; teamOnly?: boolean; demo?: boolean }) {
  return demo ? <ProfessorAccountContent title={title} teamOnly={teamOnly} demo rows={[{ TeamID: -1, TeamName: 'Demo Bistro', FirmNumber: 1, RoundNumber: 5, SubmittedAt: null }]} /> : <ProfessorAccountLive title={title} teamOnly={teamOnly} />
}

function PresentationReset() {
  const [available, setAvailable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/professor/presentation/status', { signal: controller.signal, cache: 'no-store' })
      .then((response) => { if (response.ok) setAvailable(true) }).catch(() => {})
    return () => controller.abort()
  }, [])
  if (!available) return null
  async function reset() {
    if (!window.confirm('Reset the presentation to its initial Q1-complete and Q2-pending state? Q2 decisions and results will be restored. Accounts and sessions will be preserved.')) return
    setBusy(true); setMessage('')
    try {
      const response = await fetch('/api/professor/presentation/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: 'reset-presentation' }) })
      if (!response.ok) throw new Error()
      setMessage('Presentation reset. Q1 results and original Q2 decisions are ready; Q2 results have been cleared.')
    } catch { setMessage('Unable to confirm the reset. Refresh and check the presentation state.') }
    finally { setBusy(false) }
  }
  return <Card><Button type="button" variant="outlined" disabled={busy} onClick={() => void reset()}>Reset Presentation</Button>{message && <p role="status" className="mt-3 text-sm">{message}</p>}</Card>
}

function ProfessorAccountLive({ title, teamOnly }: { title: string; teamOnly: boolean }) {
  const { selected } = useProfessorSimulation()
  if (title === 'Professor Dashboard') return <><div className="mb-4"><PageHeader title={title} /></div><SimulationManagement /><div className="mt-4"><PresentationReset /></div></>
  if (!selected) return <ProfessorAccountContent title={title} teamOnly={teamOnly} rows={[]} error="Create or select a simulation first." />
  return <ProfessorSubmissions title={title} teamOnly={teamOnly} simulationId={selected.SimulationID} />
}

function ProfessorSubmissions({ title, teamOnly, simulationId }: { title: string; teamOnly: boolean; simulationId: number }) {
  const { teamId } = useParams()
  const { data, error } = useProtectedData<{ submissions: Submission[] }>(`/professor/submissions?${simulationQuery(simulationId)}`)
  const rows = data?.submissions.filter((row) => !teamOnly || String(row.TeamID) === teamId)
  return <ProfessorAccountContent title={title} teamOnly={teamOnly} rows={rows} error={error} />
}

function ProfessorAccountContent({ title, teamOnly, rows, error, demo = false }: { title: string; teamOnly: boolean; rows?: Submission[]; error?: string; demo?: boolean }) {
  return (
    <div className="space-y-4">
      <PageHeader title={title} />
      <Card>
        {!rows ? <p role={error ? 'alert' : 'status'}>{error ?? 'Loading team submissions…'}</p>
          : rows.length === 0 ? <p>No teams found.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr>
                  <th scope="col" className="p-2">Team</th>
                  <th scope="col" className="p-2">Firm</th>
                  <th scope="col" className="p-2">Round</th>
                  <th scope="col" className="p-2">Submission status</th>
                </tr></thead>
                <tbody className="divide-y divide-deep-green/20 dark:divide-card/10">
                  {rows.map((row) => (
                    <tr key={`${row.TeamID}:${row.RoundNumber}`}>
                      <td className="p-2">{teamOnly || demo ? row.TeamName : (
                        <Link className="underline" to={`/professor/team-review/${row.TeamID}`}>{row.TeamName}</Link>
                      )}</td>
                      <td className="p-2">{row.FirmNumber ?? 'Unassigned'}</td>
                      <td className="p-2">{row.RoundNumber ?? '—'}</td>
                      <td className="p-2">{row.SubmittedAt
                        ? <>Submitted <time dateTime={row.SubmittedAt}>{row.SubmittedAt}</time></>
                        : row.RoundNumber === null ? 'No decisions' : 'Draft'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>
    </div>
  )
}

export function PendingAccountPage({ title, description }: { title: string; description: string }) {
  return <div className="space-y-4"><PageHeader title={title} /><Card><p>{description}</p></Card></div>
}
