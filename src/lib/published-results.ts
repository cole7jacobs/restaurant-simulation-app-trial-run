import type { LeaderboardTeam, StudentResults } from '../../shared/results'

export async function publishedRounds(signal: AbortSignal): Promise<(StudentResults & {teams:LeaderboardTeam[]})[]> {
  const origin = import.meta.env.VITE_PRESENTATION_ORIGIN || (import.meta.env.DEV ? '' : 'https://sampleslice-presentation.sampleslice.workers.dev')
  const response = await fetch(origin + '/api/public/published-results', {signal, credentials:'omit', cache:'no-store'})
  if (!response.ok) throw new Error('Published results unavailable')
  const { rounds } = await response.json()
  if (!Array.isArray(rounds)) throw new Error('Invalid results response')
  return rounds
}
