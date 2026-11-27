import type { StudentResults } from '../../shared/results'

export const demoRounds = [1, 2, 3, 4, 5]
export const demoTeamNames = ['Demo Bistro', 'Demo Grill', 'Demo Cafe', 'Demo Kitchen', 'Demo Tavern']
export const demoResultsPreference = 'sampleslice:demo:results:round'
export const demoLeaderboardPreference = 'sampleslice:leaderboard:demo'

export const demoKey = (round: number) => `sample-slice:demo:decisions:${round}`
export const isDemoPath = (path: string) => path === '/demo' || path.startsWith('/demo/')

export const demoQ7Key = 'sample-slice:demo:results:q7:v1'

export function readDemoQ7(): StudentResults | null {
  try {
    const raw = sessionStorage.getItem(demoQ7Key)
    return raw ? JSON.parse(raw) as StudentResults : null
  } catch { return null }
}
