import { useEffect } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import { useWorkspaceStore } from './stores/workspaceStore'
import { getCurrentTranslations } from './i18n'

// Modern Layout
import ModernLayout from './components/Layout/ModernLayout'

// Global Pages (accessible without entering tournament)
import GlobalHomePage from './components/Pages/Global/GlobalHomePage'
import TournamentsPage from './components/Pages/Global/TournamentsPage'
import GlobalTeamsPage from './components/Pages/Global/GlobalTeamsPage'
import GlobalPlayersPage from './components/Pages/Global/GlobalPlayersPage'

// Tournament Pages (accessible only when in tournament workspace)
import TournamentDashboard from './components/Pages/Tournament/TournamentDashboard'
import TournamentRounds from './components/Pages/Tournament/TournamentRounds'
import TournamentStandings from './components/Pages/Tournament/TournamentStandings'
import TournamentReports from './components/Pages/Tournament/TournamentReports'

// Windows
import StandingsWindow from './windows/StandingsWindow'
import CurrentRoundWindow from './windows/CurrentRoundWindow'

function App() {
  const location = useLocation()
  const initialize = useWorkspaceStore((state) => state.initialize)
  const isInitialized = useWorkspaceStore((state) => state.isInitialized)
  const t = getCurrentTranslations()

  useEffect(() => {
    initialize()
  }, [initialize])

  // Check if we're in a separate window
  const isStandingsWindow = location.pathname === '/standings-window'
  const isRoundWindow = location.pathname === '/round-window'

  if (!isInitialized) {
    return (
      <div className="flex items-center justify-center" style={{ minHeight: '100vh' }}>
        <div className="text-center">
          <div className="text-2xl text-brand mb-4">{t.messages.loading}</div>
        </div>
      </div>
    )
  }

  // Render separate windows without the main layout
  if (isStandingsWindow) {
    return <StandingsWindow />
  }

  if (isRoundWindow) {
    return <CurrentRoundWindow />
  }

  return (
    <Routes>
      <Route path="/" element={<ModernLayout />}>
        {/* Global Routes */}
        <Route index element={<GlobalHomePage />} />
        <Route path="tournaments" element={<TournamentsPage />} />
        <Route path="teams" element={<GlobalTeamsPage />} />
        <Route path="players" element={<GlobalPlayersPage />} />
        
        {/* Tournament Workspace Routes */}
        <Route path="tournament">
          <Route path="dashboard" element={<TournamentDashboard />} />
          <Route path="rounds" element={<TournamentRounds />} />
          <Route path="standings" element={<TournamentStandings />} />
          <Route path="reports" element={<TournamentReports />} />
        </Route>
      </Route>
    </Routes>
  )
}

export default App
