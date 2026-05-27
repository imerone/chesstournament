import { useEffect, lazy, Suspense } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import { useWorkspaceStore } from './stores/workspaceStore'

// Loading skeleton/spinner matching deep space dark theme
const LoadingSpinner = () => (
  <div style={{
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0a0a0f',
    color: '#ffffff',
    height: '100vh',
    fontFamily: "'Inter', sans-serif"
  }}>
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
      <div style={{
        width: '40px',
        height: '40px',
        borderRadius: '50%',
        border: '3px solid rgba(37, 99, 235, 0.1)',
        borderTopColor: '#2563eb',
        animation: 'spin 1s linear infinite'
      }} />
      <div style={{ fontSize: '13px', opacity: 0.6 }}>Loading Curius...</div>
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
const TournamentRounds = lazy(() => import('./components/Pages/Tournament/TournamentRounds'))
const TournamentStandings = lazy(() => import('./components/Pages/Tournament/TournamentStandings'))
const TournamentReports = lazy(() => import('./components/Pages/Tournament/TournamentReports'))

// Windows
const StandingsWindow = lazy(() => import('./windows/StandingsWindow'))
const CurrentRoundWindow = lazy(() => import('./windows/CurrentRoundWindow'))

function App() {
  const location = useLocation()
  const initialize = useWorkspaceStore((state) => state.initialize)
  const isInitialized = useWorkspaceStore((state) => state.isInitialized)

  useEffect(() => {
    initialize()
  }, [initialize])

  // Check if we're in a separate window
  const isStandingsWindow = location.pathname === '/standings-window'
  const isRoundWindow = location.pathname === '/round-window'

  if (!isInitialized) {
    return <LoadingSpinner />
  }

  // Render separate windows without the main layout
  if (isStandingsWindow) {
    return (
      <Suspense fallback={<LoadingSpinner />}>
        <StandingsWindow />
      </Suspense>
    )
  }

  if (isRoundWindow) {
    return (
      <Suspense fallback={<LoadingSpinner />}>
        <CurrentRoundWindow />
      </Suspense>
    )
  }

  return (
    <Suspense fallback={<LoadingSpinner />}>
      <Routes>
        {/* Public Auth Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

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
            <Route path="rounds" element={<TournamentRounds />} />
            <Route path="standings" element={<TournamentStandings />} />
            <Route path="reports" element={<TournamentReports />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  )
}

export default App
