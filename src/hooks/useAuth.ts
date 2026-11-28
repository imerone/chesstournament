import { create } from 'zustand'
import type { UserRole } from '../types'
import { useWorkspaceStore } from '../stores/workspaceStore'

export const PBKDF2_ITERATIONS = 100_000
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000 // 12 hours

export interface User {
  id: string
  username: string
  name: string
  email?: string
  passwordHash?: string
  salt?: string
  iterations?: number
  hashAlgorithm?: 'pbkdf2-sha256' | 'legacy-sha256'
  role: UserRole
  isActive?: boolean
  mustChangePassword?: boolean
  createdBy?: string | null
  createdAt: string
  updatedAt?: string
  lastLoginAt?: string | null
}

interface AuthState {
  currentUser: User | null
  users: User[]
  isInitialized: boolean
  sessionError: string | null
  setCurrentUser: (user: User | null) => void
  setUsers: (users: User[]) => void
  setInitialized: (val: boolean) => void
  setSessionError: (msg: string | null) => void
}

function purgeLegacyClientAuthStorage(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('curius_users')
      localStorage.removeItem('curius_session')
      localStorage.removeItem('curius_session_meta')
    }
  } catch {
    // Ignore storage errors
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  currentUser: null,
  users: [],
  isInitialized: false,
  sessionError: null,
  setCurrentUser: (user) => set({ currentUser: user }),
  setUsers: (users) => set({ users }),
  setInitialized: (val) => set({ isInitialized: val }),
  setSessionError: (msg) => set({ sessionError: msg }),
}))

// ============================================================================
// CRYPTOGRAPHIC UTILITIES (Preserved for tests & client/shared validation)
// ============================================================================

export async function sha256(message: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(message)
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function generateSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim()
  const len = Math.floor(clean.length / 2)
  const out = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export async function derivePbkdf2Hash(
  password: string,
  saltHex: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<string> {
  const enc = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  )
  const saltBytes = hexToBytes(saltHex)
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  )
  const hashArray = Array.from(new Uint8Array(derivedBits))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function createSaltedPasswordPayload(password: string): Promise<{
  passwordHash: string
  salt: string
  iterations: number
  hashAlgorithm: 'pbkdf2-sha256'
}> {
  const salt = generateSaltHex(16)
  const passwordHash = await derivePbkdf2Hash(password, salt, PBKDF2_ITERATIONS)
  return {
    passwordHash,
    salt,
    iterations: PBKDF2_ITERATIONS,
    hashAlgorithm: 'pbkdf2-sha256',
  }
}

export async function verifyUserPassword(
  user: Pick<User, 'passwordHash' | 'salt' | 'iterations' | 'hashAlgorithm'>,
  password: string
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  if (user.hashAlgorithm === 'pbkdf2-sha256' && user.salt && user.passwordHash) {
    const computed = await derivePbkdf2Hash(
      password,
      user.salt,
      user.iterations || PBKDF2_ITERATIONS
    )
    return { valid: computed === user.passwordHash, needsUpgrade: false }
  }

  if (user.passwordHash) {
    const legacyHash = await sha256(password)
    if (user.passwordHash === legacyHash) {
      return { valid: true, needsUpgrade: true }
    }
  }
  return { valid: false, needsUpgrade: false }
}

export function canAccessArbiterTools(role?: UserRole | null, email?: string | null): boolean {
  if (email && email.toLowerCase() === 'admin@curius.lol') return true
  return role === 'admin' || role === 'arbiter'
}

export function canAccessAdminPanel(role?: UserRole | null, email?: string | null): boolean {
  if (email && email.toLowerCase() === 'admin@curius.lol') return true
  return role === 'admin'
}

// ============================================================================
// SERVER-VERIFIED SESSION & ADMIN API CLIENT
// ============================================================================

let inFlightSessionInit: Promise<User | null> | null = null

export async function initializeAuthSession(force = false): Promise<User | null> {
  if (!force && inFlightSessionInit) return inFlightSessionInit
  purgeLegacyClientAuthStorage()

  if (typeof fetch !== 'function') {
    useAuthStore.getState().setInitialized(true)
    return useAuthStore.getState().currentUser
  }

  inFlightSessionInit = (async () => {
    try {
      const res = await fetch('/api/auth/session', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      })
      const ct = res.headers.get('content-type') || ''
      if (!ct.includes('application/json')) {
        useAuthStore.setState({ currentUser: null, users: [], isInitialized: true })
        await useWorkspaceStore.getState().clearUserSessionData()
        return null
      }
      const data = (await res.json()) as {
        ok?: boolean
        authenticated?: boolean
        user?: User | null
        error?: string
      }

      if (res.ok && data.authenticated && data.user && data.user.isActive !== false) {
        useAuthStore.setState({
          currentUser: data.user,
          isInitialized: true,
          sessionError: null,
        })
        await useWorkspaceStore.getState().initializeForUser(data.user)
        return data.user
      }

      useAuthStore.setState({
        currentUser: null,
        users: [],
        isInitialized: true,
        sessionError: data.error || null,
      })
      await useWorkspaceStore.getState().clearUserSessionData()
      return null
    } catch {
      useAuthStore.setState({ currentUser: null, users: [], isInitialized: true })
      await useWorkspaceStore.getState().clearUserSessionData()
      return null
    } finally {
      inFlightSessionInit = null
    }
  })()

  return inFlightSessionInit
}

export function forceSessionInvalidation(reason?: string): void {
  useAuthStore.setState({
    currentUser: null,
    users: [],
    isInitialized: true,
    sessionError: reason || 'Session expired',
  })
  void useWorkspaceStore.getState().clearUserSessionData()
}

export function useAuth() {
  const { currentUser, users, isInitialized, sessionError } = useAuthStore()

  const login = async (
    username: string,
    password: string
  ): Promise<{ success: boolean; errorCode?: 'disabled' | 'invalid' | 'error'; error?: string }> => {
    purgeLegacyClientAuthStorage()
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        authenticated?: boolean
        user?: User
        error?: string
      }

      if (!res.ok || !data?.ok || !data?.user) {
        return {
          success: false,
          errorCode: res.status === 403 ? 'disabled' : res.status === 401 ? 'invalid' : 'error',
          error: data?.error || 'Invalid username or password',
        }
      }

      useAuthStore.setState({
        currentUser: data.user,
        users: [],
        isInitialized: true,
        sessionError: null,
      })
      await useWorkspaceStore.getState().initializeForUser(data.user)
      return { success: true }
    } catch {
      return { success: false, errorCode: 'error', error: 'Network error while signing in.' }
    }
  }

  const logout = async (): Promise<void> => {
    purgeLegacyClientAuthStorage()
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      })
    } catch {
      // Clear local session regardless of network availability
    }
    useAuthStore.setState({
      currentUser: null,
      users: [],
      isInitialized: true,
      sessionError: null,
    })
    await useWorkspaceStore.getState().clearUserSessionData()
  }

  const changeOwnPassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const data = (await res.json()) as { ok?: boolean; user?: User; error?: string }
      if (!res.ok || !data?.ok || !data.user) {
        return { success: false, error: data?.error || 'Could not update password' }
      }
      useAuthStore.setState({ currentUser: data.user })
      return { success: true }
    } catch {
      return { success: false, error: 'Network error while changing password.' }
    }
  }

  const fetchUsers = async (): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/admin/users', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      })
      if (res.status === 401 || res.status === 403) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string }
        if (res.status === 401) forceSessionInvalidation(errData.error)
        return { success: false, error: errData.error || 'Access denied' }
      }
      const data = (await res.json()) as { ok?: boolean; users?: User[]; error?: string }
      if (!res.ok || !data?.ok) {
        return { success: false, error: data?.error || 'Failed to load users' }
      }
      useAuthStore.setState({ users: data.users || [] })
      return { success: true }
    } catch {
      return { success: false, error: 'Network error while loading users' }
    }
  }

  const createUser = async (input: {
    username: string
    name: string
    password: string
    role: UserRole
  }): Promise<{ success: boolean; user?: User; error?: string }> => {
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      const data = (await res.json()) as { ok?: boolean; user?: User; error?: string }
      if (!res.ok || !data?.ok || !data.user) {
        return { success: false, error: data?.error || 'Failed to create user' }
      }
      useAuthStore.setState((s) => ({ users: [data.user!, ...s.users] }))
      return { success: true, user: data.user }
    } catch {
      return { success: false, error: 'Network error while creating user' }
    }
  }

  const updateUser = async (input: {
    id: string
    name?: string
    role?: UserRole
    isActive?: boolean
    password?: string
  }): Promise<{ success: boolean; user?: User; error?: string }> => {
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      const data = (await res.json()) as { ok?: boolean; user?: User; error?: string }
      if (!res.ok || !data?.ok || !data.user) {
        return { success: false, error: data?.error || 'Failed to update user' }
      }
      useAuthStore.setState((s) => ({
        users: s.users.map((u) => (u.id === data.user!.id ? data.user! : u)),
      }))
      return { success: true, user: data.user }
    } catch {
      return { success: false, error: 'Network error while updating user' }
    }
  }

  const deleteUser = async (userId: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch(`/api/admin/users?id=${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      })
      const data = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok || !data?.ok) {
        return { success: false, error: data?.error || 'Failed to delete user' }
      }
      useAuthStore.setState((s) => ({ users: s.users.filter((u) => u.id !== userId) }))
      return { success: true }
    } catch {
      return { success: false, error: 'Network error while deleting user' }
    }
  }

  const updateUserRole = (userId: string, role: UserRole) => updateUser({ id: userId, role })
  const toggleUserActive = (userId: string, isActive: boolean) => updateUser({ id: userId, isActive })

  const isAdmin = (): boolean => {
    return currentUser?.role === 'admin' && currentUser?.isActive !== false
  }

  const isArbiter = (): boolean => {
    return (
      (currentUser?.role === 'admin' || currentUser?.role === 'arbiter') &&
      currentUser?.isActive !== false
    )
  }

  return {
    currentUser,
    users,
    isInitialized,
    sessionError,
    initSession: initializeAuthSession,
    login,
    logout,
    changeOwnPassword,
    fetchUsers,
    createUser,
    updateUser,
    updateUserRole,
    toggleUserActive,
    deleteUser,
    isAdmin,
    isArbiter,
  }
}
