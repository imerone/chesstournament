import { useEffect, lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { initializeAuthSession } from './hooks/useAuth'
import { useWorkspaceStore } from './stores/workspaceStore'

// Loading skeleton/spinner matching deep space dark theme
const LoadingSpinner = () => (
  <div style={{
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--bg-page)',
    color: 'var(--text-primary)',
    height: '100vh',
    fontFamily: "'Inter', sans-serif"
  }}>
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
      <div style={{
        width: '36px',
        height: '36px',
        borderRadius: '50%',
        border: '3px solid var(--border-color)',
        borderTopColor: 'var(--brand-violet)',
        animation: 'spin 1s linear infinite'
      }} />
      <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Loading Curius...</div>
    </div>
  </div>
)

// Protected Route Guard
import ProtectedRoute from './components/Auth/ProtectedRoute'

// Auth Pages (Lazy Loaded)
const LoginPage = lazy(() => import('./components/Auth/LoginPage'))
const RegisterPage = lazy(() => import('./components/Auth/RegisterPage'))

// Admin Pages (Lazy Loaded)
const AdminLayout = lazy(() => import('./components/Admin/AdminLayout'))
const AdminDashboard = lazy(() => import('./components/Admin/AdminDashboard'))
const AdminUsers = lazy(() => import('./components/Admin/AdminUsers'))

// Modern Layout
const ModernLayout = lazy(() => import('./components/Layout/ModernLayout'))

// Global Pages
const GlobalHomePage = lazy(() => import('./components/Pages/Global/GlobalHomePage'))
const TournamentsPage = lazy(() => import('./components/Pages/Global/TournamentsPage'))
const GlobalTeamsPage = lazy(() => import('./components/Pages/Global/GlobalTeamsPage'))
const GlobalPlayersPage = lazy(() => import('./components/Pages/Global/GlobalPlayersPage'))

// Tournament Pages
const TournamentDashboard = lazy(() => import('./components/Pages/Tournament/TournamentDashboard'))
const TournamentRulesPage = lazy(() => import('./components/Pages/Tournament/TournamentRulesPage'))
const TournamentParticipants = lazy(() => import('./components/Pages/Tournament/TournamentParticipants'))
const TournamentRounds = lazy(() => import('./components/Pages/Tournament/TournamentRounds'))
const TournamentStandings = lazy(() => import('./components/Pages/Tournament/TournamentStandings'))
const ArbiterWorkspace = lazy(() => import('./components/Pages/Tournament/ArbiterWorkspace'))
const TournamentReports = lazy(() => import('./components/Pages/Tournament/TournamentReports'))

// Windows
const StandingsWindow = lazy(() => import('./windows/StandingsWindow'))
const CurrentRoundWindow = lazy(() => import('./windows/CurrentRoundWindow'))
const LiveHallWindow = lazy(() => import('./windows/LiveHallWindow'))
const SpectatorPage = lazy(() => import('./windows/SpectatorPage'))

function App() {
  const location = useLocation()
  const initialize = useWorkspaceStore((state) => state.initialize)
  const isInitialized = useWorkspaceStore((state) => state.isInitialized)

  useEffect(() => {
    initialize()
    const pathNow = window.location.pathname.replace(/\/+$/, '') || '/'
    const isPublicSpectator =
      pathNow === '/s' ||
      pathNow.startsWith('/s/') ||
      pathNow === '/spectator' ||
      pathNow.startsWith('/spectator/')
    if (!isPublicSpectator) {
      void initializeAuthSession()
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'curius-theme' && (e.newValue === 'light' || e.newValue === 'dark')) {
        useWorkspaceStore.getState().setTheme(e.newValue)
      }
      if (e.key === 'curius-language' && (e.newValue === 'en' || e.newValue === 'kz' || e.newValue === 'ru')) {
        useWorkspaceStore.getState().setLanguage(e.newValue)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [initialize])

  // Check if we're in a separate window (public live hall & /s/:code short spectator portal)
  const normalizedPath = location.pathname.replace(/\/+$/, '') || '/'
  const isStandingsWindow = normalizedPath === '/standings-window'
  const isRoundWindow = normalizedPath === '/round-window'
  const isInfoWindow = normalizedPath === '/info-window'
  const isSpectatorWindow =
    normalizedPath === '/s' ||
    normalizedPath.startsWith('/s/') ||
    normalizedPath === '/spectator' ||
    normalizedPath.startsWith('/spectator/')

  if (!isInitialized) {
    return <LoadingSpinner />
  }

  // Render separate projector/live windows STRICTLY behind authentication
  if (isStandingsWindow) {
    return (
      <ProtectedRoute>
        <Suspense fallback={<LoadingSpinner />}>
          <StandingsWindow />
        </Suspense>
      </ProtectedRoute>
    )
  }

  if (isRoundWindow) {
    return (
      <ProtectedRoute>
        <Suspense fallback={<LoadingSpinner />}>
          <CurrentRoundWindow />
        </Suspense>
      </ProtectedRoute>
    )
  }

  if (isInfoWindow) {
    return (
      <ProtectedRoute>
        <Suspense fallback={<LoadingSpinner />}>
          <LiveHallWindow initialMode="standings" />
        </Suspense>
      </ProtectedRoute>
    )
  }

  if (isSpectatorWindow) {
    return (
      <Suspense fallback={<LoadingSpinner />}>
        <SpectatorPage />
      </Suspense>
    )
  }

  return (
    <Suspense fallback={<LoadingSpinner />}>
      <Routes>
        {/* Public Sign-In & Disabled Registration Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/signup" element={<RegisterPage />} />

        {/* Protected Admin Routes */}
        <Route path="/admin" element={
          <ProtectedRoute adminOnly>
            <AdminLayout />
          </ProtectedRoute>
        }>
          <Route index element={<AdminDashboard />} />
          <Route path="users" element={<AdminUsers />} />
        </Route>

        {/* Protected Main App Routes */}
        <Route path="/" element={
          <ProtectedRoute>
            <ModernLayout />
          </ProtectedRoute>
        }>
          {/* Global Routes */}
          <Route index element={<GlobalHomePage />} />
          <Route path="tournaments" element={<TournamentsPage />} />
          <Route path="teams" element={<GlobalTeamsPage />} />
          <Route path="players" element={<GlobalPlayersPage />} />
          
          {/* Tournament Workspace Routes */}
          <Route path="tournament">
            <Route path="dashboard" element={<TournamentDashboard />} />
            <Route path="rules" element={<TournamentRulesPage />} />
            <Route path="participants" element={<TournamentParticipants />} />
            <Route path="rounds" element={<TournamentRounds />} />
            <Route path="standings" element={<TournamentStandings />} />
            <Route path="arbiter" element={<ArbiterWorkspace />} />
            <Route path="reports" element={<TournamentReports />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default App
