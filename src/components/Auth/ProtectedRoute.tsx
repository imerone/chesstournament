import { Navigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'

interface ProtectedRouteProps {
  children: React.ReactNode
  adminOnly?: boolean
}

export function ProtectedRoute({ children, adminOnly = false }: ProtectedRouteProps) {
  const { currentUser, isInitialized, isAdmin } = useAuth()

  if (!isInitialized) {
    // Show a premium loading container matching the dark deep space theme
    return (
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
          <div className="animate-spin" style={{
            width: '36px',
            height: '36px',
            borderRadius: '50%',
            border: '3px solid var(--border-color)',
            borderTopColor: 'var(--brand-violet)'
          }} />
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Loading Curius...</div>
        </div>
      </div>
    )
  }

  if (!currentUser) {
    return <Navigate to="/login" replace />
  }

  if (adminOnly && !isAdmin()) {
    sessionStorage.setItem('curius_toast', 'Access denied')
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}
export default ProtectedRoute
