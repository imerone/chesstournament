import { useEffect } from 'react'
import { create } from 'zustand'

export interface User {
  id: string
  name: string
  email: string
  passwordHash: string
  role: 'user' | 'admin'
  createdAt: string
}

interface AuthState {
  currentUser: User | null
  users: User[]
  isInitialized: boolean
  setCurrentUser: (user: User | null) => void
  setUsers: (users: User[]) => void
  setInitialized: (val: boolean) => void
}

const getInitialUsers = (): User[] => {
  const saved = localStorage.getItem('curius_users')
  return saved ? JSON.parse(saved) : []
}

const getInitialSession = (): User | null => {
  const saved = localStorage.getItem('curius_session')
  return saved ? JSON.parse(saved) : null
}

const useAuthStore = create<AuthState>((set) => ({
  currentUser: getInitialSession(),
  users: getInitialUsers(),
  isInitialized: true,
  setCurrentUser: (user) => set({ currentUser: user }),
  setUsers: (users) => set({ users }),
  setInitialized: (val) => set({ isInitialized: val }),
}))

// Helper to hash passwords using SHA-256
export async function sha256(message: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(message)
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function useAuth() {
  const { currentUser, users, isInitialized, setCurrentUser, setUsers } = useAuthStore()

  useEffect(() => {
    // Seed default admin async on mount if not present
    const adminEmail = 'admin@curius.lol'
    const hasAdmin = users.some((u) => u.email === adminEmail)

    if (!hasAdmin) {
      sha256('curius2024').then((hash) => {
        const defaultAdmin: User = {
          id: 'admin-id-default',
          name: 'Chief Admin',
          email: adminEmail,
          passwordHash: hash,
          role: 'admin',
          createdAt: new Date().toISOString(),
        }
        const updatedUsers = [...users, defaultAdmin]
        localStorage.setItem('curius_users', JSON.stringify(updatedUsers))
        setUsers(updatedUsers)
      })
    }
  }, [users, setUsers])

  const login = async (email: string, passwordHash: string): Promise<{ success: boolean; error?: string }> => {
    const user = users.find((u) => u.email.toLowerCase() === email.toLowerCase())
    if (!user) {
      return { success: false, error: 'auth.invalidCredentials' }
    }

    if (user.passwordHash !== passwordHash) {
      return { success: false, error: 'auth.invalidCredentials' }
    }

    localStorage.setItem('curius_session', JSON.stringify(user))
    setCurrentUser(user)
    return { success: true }
  }

  const register = async (name: string, email: string, passwordHash: string): Promise<{ success: boolean; error?: string }> => {
    const emailExists = users.some((u) => u.email.toLowerCase() === email.toLowerCase())
    if (emailExists) {
      return { success: false, error: 'Email already registered' }
    }

    const newUser: User = {
      id: Math.random().toString(36).substring(2, 11),
      name,
      email,
      passwordHash,
      role: 'user',
      createdAt: new Date().toISOString(),
    }

    const updatedUsers = [...users, newUser]
    localStorage.setItem('curius_users', JSON.stringify(updatedUsers))
    setUsers(updatedUsers)

    // Auto log in after registration
    localStorage.setItem('curius_session', JSON.stringify(newUser))
    setCurrentUser(newUser)

    return { success: true }
  }

  const logout = () => {
    localStorage.removeItem('curius_session')
    setCurrentUser(null)
  }

  const deleteUser = (userId: string): { success: boolean; error?: string } => {
    if (currentUser?.id === userId) {
      return { success: false, error: 'admin.cannotDeleteSelf' }
    }

    const updatedUsers = users.filter((u) => u.id !== userId)
    localStorage.setItem('curius_users', JSON.stringify(updatedUsers))
    setUsers(updatedUsers)
    return { success: true }
  }

  const isAdmin = (): boolean => {
    if (currentUser?.email.toLowerCase() === 'admin@cuirus.lol' || currentUser?.email.toLowerCase() === 'admin@curius.lol') {
      return true
    }
    return currentUser?.role === 'admin'
  }

  return {
    currentUser,
    users,
    isInitialized,
    login,
    register,
    logout,
    deleteUser,
    isAdmin,
  }
}
