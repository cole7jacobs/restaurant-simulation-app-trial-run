import { LeaderboardPage } from './routes/shared/LeaderboardPage'
import { ProfessorImportPage } from './routes/professor/ProfessorImportPage'
import { StudentDecisionForm } from './routes/student/StudentDecisionForm'
import type { ReactElement } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { DevPreviewProvider, useDevPreview } from './context/DevPreviewContext'
import { LoginPage } from './routes/LoginPage'
import { NotFoundPage } from './routes/NotFoundPage'
import { StudentLayout } from './routes/student/StudentLayout'
import { StudentHomePage } from './routes/student/StudentHomePage'
import { ResultsPage } from './routes/student/ResultsPage'
import { StudentResultsDashboard } from './routes/student/StudentResultsDashboard'
import { ProfessorLayout } from './routes/professor/ProfessorLayout'
import { ProfessorHomePage } from './routes/professor/ProfessorHomePage'
import { SubmissionsPage } from './routes/professor/SubmissionsPage'
import { TeamReviewPage } from './routes/professor/TeamReviewPage'
import { ProfessorRFIPage, RFIPage } from './routes/professor/RFIPage'
import { ImportPage } from './routes/professor/ImportPage'
import { DevPreviewSelector } from './routes/DevPreviewSelector'
import { AuthProvider, DemoAuthProvider, useAuth } from './context/AuthContext'
import { ProfessorAccountPage, StudentAccountHome } from './routes/AccountPages'
import { Button } from './components/ui/Button'
import { ProfessorSimulationProvider, useProfessorSimulation } from './context/SimulationContext'
import { ProfessorRegistrationPage } from './routes/ProfessorRegistrationPage'
import { PresentationLandingPage } from './routes/PresentationLandingPage'
import { isPresentationEnvironment } from './lib/presentation'

function RoleLayout({ role, children }: { role: 'student' | 'professor'; children: ReactElement }) {
  const { session, ready, expired, unavailable, refresh } = useAuth()
  const { role: previewRole } = useDevPreview()
  if (!ready) return <p role="status" className="p-6">Checking session…</p>
  if (session) {
    if (unavailable) return <SessionUnavailable retry={refresh} />
    return session.account.role === role ? children : <Navigate to={`/${session.account.role}/home`} replace />
  }
  if (import.meta.env.DEV && !expired && previewRole) {
    return previewRole === role ? children : <Navigate to={`/${previewRole}/home`} replace />
  }
  return <Navigate to={isPresentationEnvironment() ? '/presentation' : '/login'} replace />
}

function SessionUnavailable({ retry }: { retry: () => Promise<void> }) {
  return <main className="p-6 space-y-4">
    <p role="alert">Unable to check your session.</p>
    <Button onClick={() => void retry()}>Try again</Button>
  </main>
}

function RolePage({ preview, signedIn }: { preview: ReactElement; signedIn: ReactElement }) {
  return useAuth().session ? signedIn : preview
}

function HomeRedirect() {
  const { session, ready, expired } = useAuth()
  const { role } = useDevPreview()
  if (!ready) return <p role="status" className="p-6">Checking session…</p>
  const active = session?.account.role ?? (import.meta.env.DEV && !expired ? role : null)
  return <Navigate to={active ? `/${active}/home` : (isPresentationEnvironment() ? '/presentation' : '/login')} replace />
}

function AppRoutes() {
  const location = useLocation()
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/presentation" element={<PresentationLandingPage />} />
      <Route path="/register/professor" element={<ProfessorRegistrationPage />} />
      {import.meta.env.DEV && <Route path="/dev" element={<DevPreviewSelector />} />}

      <Route path="/demo" element={<Navigate to="/demo/student/results" replace />} />
      <Route path="/demo/student" element={<StudentLayout />}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<StudentAccountHome demo />} />
        <Route path="decisions" element={<StudentDecisionForm />} />
        <Route path="results" element={<StudentResultsDashboard key={location.key} demo />} />
        <Route path="leaderboard" element={<LeaderboardPage key={location.key} role="student" demo />} />
      </Route>
      <Route path="/student" element={<RoleLayout role="student"><StudentLayout /></RoleLayout>}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<RolePage preview={<StudentHomePage />} signedIn={<StudentAccountHome />} />} />
        <Route path="decisions" element={<StudentDecisionForm />} />
        <Route path="review" element={<StudentDecisionForm review />} />
        <Route path="results" element={<RolePage preview={<ResultsPage />} signedIn={<StudentResultsDashboard />} />} />
        <Route path="leaderboard" element={<LeaderboardPage role="student" />} />
      </Route>

      <Route path="/professor" element={<RoleLayout role="professor"><ProfessorSimulationProvider><ProfessorLayoutReady /></ProfessorSimulationProvider></RoleLayout>}>
        <Route index element={<Navigate to="home" replace />} />
        <Route path="home" element={<RolePage preview={<ProfessorHomePage />} signedIn={<ProfessorAccountPage title="Professor Dashboard" />} />} />
        <Route path="submissions" element={<RolePage preview={<SubmissionsPage />} signedIn={<ProfessorAccountPage title="Team Submissions" />} />} />
        <Route path="leaderboard" element={<ProfessorLeaderboard />} />
        <Route path="team-review/:teamId" element={<RolePage preview={<TeamReviewPage />} signedIn={<ProfessorAccountPage title="Team Decision Review" teamOnly />} />} />
        <Route path="rfi" element={<RolePage preview={<RFIPage />} signedIn={<ProfessorRFIPage />} />} />
        <Route path="import" element={<RolePage preview={<ImportPage />} signedIn={<ProfessorImportPage />} />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

function ProfessorLeaderboard() {
  const { selected } = useProfessorSimulation()
  return <LeaderboardPage role="professor" simulationId={selected?.SimulationID} roundCount={selected?.RoundCount} />
}

function ProfessorLayoutReady() {
  const { selected, loading, error } = useProfessorSimulation()
  if (!isPresentationEnvironment()) return <ProfessorLayout />
  if (loading) return <main className="p-6"><p role="status">Loading presentation simulation…</p></main>
  if (error) return <main className="p-6"><p role="alert">Unable to load the presentation simulation. Reload to try again.</p></main>
  if (!selected) return <main className="p-6"><p role="alert">The presentation simulation is not configured.</p></main>
  return <ProfessorLayout />
}

export function App() {
  const { pathname } = useLocation()
  const Provider = pathname === '/demo' || pathname.startsWith('/demo/') ? DemoAuthProvider : AuthProvider
  return (
    <Provider>
      <DevPreviewProvider>
        <AppRoutes />
      </DevPreviewProvider>
    </Provider>
  )
}
