import { DemoControls, DemoFooter } from '../../components/ui/DemoControls'
import { Link, Outlet, useLocation, useMatch } from 'react-router-dom'
import { SkipLink } from '../../components/ui/SkipLink'
import { usePageTitle } from '../../components/ui/usePageTitle'
import { DarkModeToggle } from '../../components/ui/DarkModeToggle'
import { SessionControls } from '../../components/ui/SessionControls'
import { useAuth } from '../../context/AuthContext'
import { DevPreviewBanner } from '../../components/ui/DevPreviewBanner'
import { useProfessorSimulation } from '../../context/SimulationContext'
import { PresentationControls } from '../../components/ui/PresentationControls'
import { isPresentationEnvironment } from '../../lib/presentation'

const NAV_TABS = [
  { label: 'Home', to: '/professor/home' },
  { label: 'Submissions', to: '/professor/submissions' },
  { label: 'RFI Generation', to: '/professor/rfi' },
  { label: 'FR.LST Import', to: '/professor/import' },
  { label: 'Leaderboard', to: '/professor/leaderboard' },
] as const

export function ProfessorLayout() {
  const { session } = useAuth()
  const { pathname } = useLocation()
  const demo = pathname.startsWith('/demo/')
  const teamReview = useMatch('/professor/team-review/:teamId')
  const { simulations, selected, select, loading } = useProfessorSimulation()
  usePageTitle(teamReview ? 'Team Review' : NAV_TABS.find((t) => t.to === pathname.toLowerCase().replace(/^\/demo/, '').replace(/\/+$/, ''))?.label ?? 'Professor')

  return (
    <div className="min-h-screen bg-card dark:bg-dark-bg flex flex-col">
      <SkipLink />
      {/* Top navigation bar */}
      <header className="sticky top-0 z-10 border-b border-deep-green/20 bg-card/90 backdrop-blur dark:border-card/10 dark:bg-dark-bg/90">
        {demo && <DemoControls />}
        <nav
          className="max-w-6xl mx-auto flex flex-wrap items-center gap-x-4 gap-y-0 px-4 py-1"
          aria-label="Professor navigation"
        >
          {/* Wordmark */}
          <img
            src="/sample-slice-icon.png"
            alt=""
            className="order-1 h-[84px] w-[84px] shrink-0 object-contain"
          />
          <span className="order-1 shrink-0 font-heading text-xl font-extrabold uppercase tracking-wide text-deep-green dark:text-card">
            Sample<span className="text-primary">Slice</span>
          </span>

          {/* Nav tabs */}
          <div className="order-2 flex w-full items-center gap-0 flex-wrap sm:w-auto sm:grow">
            {NAV_TABS.filter(({ label }) => (session && !demo) || label !== 'Leaderboard').map(({ label, to }) => {
              const isCurrent = pathname.toLowerCase().replace(/^\/demo/, '').replace(/\/+$/, '') === to
              const isSection = Boolean(teamReview) && label === 'Submissions'

              return (
                <Link
                  key={to}
                  to={demo ? '/demo' + to : to}
                  aria-current={isCurrent ? 'page' : isSection ? 'location' : undefined}
                  className={[
                    'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-3 sm:px-4 border-b-2 font-body text-sm font-medium uppercase tracking-wider transition-colors',
                    isCurrent || isSection
                      ? 'border-primary text-deep-green dark:text-card'
                      : 'border-transparent text-deep-green/70 dark:text-card/70 hover:text-deep-green dark:hover:text-card',
                  ].join(' ')}
                >
                  {label}
                </Link>
              )
            })}
          </div>

          {/* Right-side controls */}
          <div className="order-1 ml-auto flex items-center gap-3 sm:order-3">
            {session && <PresentationControls role="professor" />}
            {/* Phase 2: replace with actual user name from auth session */}
            <span className="font-body text-sm text-deep-green dark:text-card hidden sm:block">
              {session?.account.name ?? 'Professor'}
            </span>
            {!demo && !isPresentationEnvironment() && <SessionControls />}
            <DarkModeToggle />
          </div>
        </nav>
      </header>

      {/* Dev preview banner — hidden when not in preview mode */}
      {!demo && !session && <DevPreviewBanner />}

      {!demo && session && <div className="border-b border-deep-green/15 bg-primary/10 dark:border-card/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-2">
          <label className="flex items-center gap-2 text-sm font-semibold">Current simulation
            <select aria-label="Current simulation" className="min-h-10 rounded border border-deep-green/30 bg-card px-3 py-2 dark:bg-dark-card"
              disabled={loading || simulations.length === 0} value={selected?.SimulationID ?? ''}
              onChange={(event) => select(Number(event.target.value))}>
              {simulations.length === 0 && <option value="">No simulation selected</option>}
              {simulations.map((simulation) => <option key={simulation.SimulationID} value={simulation.SimulationID}>
                {simulation.SimulationName}{simulation.Status === 'archived' ? ' (Archived)' : ''}
              </option>)}
            </select>
          </label>
          {selected && <span className="text-sm">{selected.CreatedTeams}/{selected.TeamCount} teams · Q1–Q{selected.RoundCount}</span>}
        </div>
      </div>}

      {/* Page content */}
      <main id="main-content" tabIndex={-1} className="flex-1 max-w-6xl mx-auto w-full px-4 py-4 sm:py-5 focus:outline-none">
        <Outlet />
      </main>
      {demo && <DemoFooter />}
    </div>
  )
}
