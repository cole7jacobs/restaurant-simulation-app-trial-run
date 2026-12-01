import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useAuth } from './AuthContext'

export type ProfessorSimulation = {
  SimulationID: number
  SimulationName: string
  TeamCount: number
  RoundCount: number
  CreatedAt: string
  Status: 'active' | 'archived'
  CreatedTeams: number
}

type SimulationState = {
  simulations: ProfessorSimulation[]
  selected: ProfessorSimulation | null
  loading: boolean
  error: string
  select: (simulationId: number) => void
  refresh: () => Promise<void>
}

const storageKey = 'sampleslice-professor-simulation'
const SimulationContext = createContext<SimulationState | null>(null)

export function ProfessorSimulationProvider({ children }: { children: ReactNode }) {
  const { session, expire } = useAuth()
  const [simulations, setSimulations] = useState<ProfessorSimulation[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    try {
      const value = Number(sessionStorage.getItem(storageKey))
      return Number.isSafeInteger(value) && value > 0 ? value : null
    } catch {
      return null
    }
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    if (session?.account.role !== 'professor') {
      setSimulations([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/professor/simulations', { cache: 'no-store' })
      if (response.status === 401) {
        expire()
        return
      }
      if (!response.ok) throw new Error()
      const data: { simulations: ProfessorSimulation[] } = await response.json()
      setSimulations(data.simulations)
      setSelectedId((current) => data.simulations.some(({ SimulationID }) => SimulationID === current)
        ? current : data.simulations.find(({ Status }) => Status === 'active')?.SimulationID
          ?? data.simulations[0]?.SimulationID ?? null)
    } catch {
      setError('Unable to load your simulations. Reload to try again.')
    } finally {
      setLoading(false)
    }
  }, [expire, session?.account.role])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    try {
      if (selectedId === null) sessionStorage.removeItem(storageKey)
      else sessionStorage.setItem(storageKey, String(selectedId))
    } catch {
      // Selecting a simulation still works when optional browser storage is unavailable.
    }
  }, [selectedId])

  const selected = simulations.find(({ SimulationID }) => SimulationID === selectedId) ?? null
  return <SimulationContext.Provider value={{
    simulations, selected, loading, error,
    select: setSelectedId,
    refresh,
  }}>{children}</SimulationContext.Provider>
}

export function useProfessorSimulation() {
  const context = useContext(SimulationContext)
  if (!context) throw new Error('ProfessorSimulationProvider is required.')
  return context
}

export function useOptionalProfessorSimulation() {
  return useContext(SimulationContext)
}

export function simulationQuery(simulationId: number) {
  return `simulationId=${encodeURIComponent(String(simulationId))}`
}
