import { useEffect } from 'react'
import { create } from 'zustand'
import type { UserRole } from '../types'

export const PBKDF2_ITERATIONS = 100_000
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000 // 12 hours
const USERS_STORAGE_KEY = 'curius_users'
const SESSION_STORAGE_KEY = 'curius_session'
const SESSION_META_KEY = 'curius_session_meta'

export interface User {
  id: string
  name: string
  email: string
  passwordHash: string
  salt?: string
  iterations?: number
  hashAlgorithm?: 'pbkdf2-sha256' | 'legacy-sha256'
  role: UserRole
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

function safeStorageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value)
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function safeStorageRemove(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key)
    }
  } catch {
    // Ignore
  }
}

const getInitialUsers = (): User[] => {
  try {
    const saved = safeStorageGet(USERS_STORAGE_KEY)
    return saved ? (JSON.parse(saved) as User[]) : []
  } catch {
    return []
  }
}

const getInitialSession = (): User | null => {
  try {
    const saved = safeStorageGet(SESSION_STORAGE_KEY)
    if (!saved) return null
    const metaRaw = safeStorageGet(SESSION_META_KEY)
    if (metaRaw) {
      const meta = JSON.parse(metaRaw) as { expiresAt?: number }
      if (meta.expiresAt && Date.now() > meta.expiresAt) {
        safeStorageRemove(SESSION_STORAGE_KEY)
        safeStorageRemove(SESSION_META_KEY)
        return null
      }
    }
    return JSON.parse(saved) as User
  } catch {
    return null
  }
}

const useAuthStore = create<AuthState>((set) => ({
  currentUser: getInitialSession(),
  users: getInitialUsers(),
  isInitialized: true,
  setCurrentUser: (user) => set({ currentUser: user }),
  setUsers: (users) => set({ users }),
  setInitialized: (val) => set({ isInitialized: val }),
}))

// Legacy unsalted SHA-256 helper kept strictly for migrating v2 accounts on login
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
  user: User,
  password: string
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  if (user.hashAlgorithm === 'pbkdf2-sha256' && user.salt) {
    const computed = await derivePbkdf2Hash(
      password,
      user.salt,
      user.iterations || PBKDF2_ITERATIONS
    )
    return { valid: computed === user.passwordHash, needsUpgrade: false }
  }

  // Fallback for legacy v2 accounts (or direct SHA-256 hashes)
  const legacyHash = await sha256(password)
  if (user.passwordHash === legacyHash) {
    return { valid: true, needsUpgrade: true }
  }
  return { valid: false, needsUpgrade: false }
}

function persistSession(user: User): void {
  safeStorageSet(SESSION_STORAGE_KEY, JSON.stringify(user))
  safeStorageSet(
    SESSION_META_KEY,
    JSON.stringify({ issuedAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS })
  )
}

export function canAccessArbiterTools(role?: UserRole | null, email?: string | null): boolean {
  if (email && email.toLowerCase() === 'admin@curius.lol') return true
  return role === 'admin' || role === 'arbiter'
}

export function canAccessAdminPanel(role?: UserRole | null, email?: string | null): boolean {
  if (email && email.toLowerCase() === 'admin@curius.lol') return true
  return role === 'admin'
}

export function useAuth() {
  const { currentUser, users, isInitialized, setCurrentUser, setUsers } = useAuthStore()

  useEffect(() => {
    // Seed default admin async on mount if not present
    const adminEmail = 'admin@curius.lol'
    const hasAdmin = users.some((u) => u.email.toLowerCase() === adminEmail)

    if (!hasAdmin) {
      createSaltedPasswordPayload('curius2024').then((sec) => {
        const currentList = useAuthStore.getState().users
        if (currentList.some((u) => u.email.toLowerCase() === adminEmail)) return
        const defaultAdmin: User = {
          id: 'admin-id-default',
          name: 'Chief Admin',
          email: adminEmail,
          ...sec,
          role: 'admin',
          createdAt: new Date().toISOString(),
        }
        const updatedUsers = [...currentList, defaultAdmin]
        safeStorageSet(USERS_STORAGE_KEY, JSON.stringify(updatedUsers))
        setUsers(updatedUsers)
      })
    }
  }, [users, setUsers])

  const login = async (
    email: string,
    rawPassword: string
  ): Promise<{ success: boolean; error?: string }> => {
    const idx = users.findIndex((u) => u.email.toLowerCase() === email.trim().toLowerCase())
    if (idx === -1) {
      return { success: false, error: 'auth.invalidCredentials' }
    }

    let user = users[idx]
    const verification = await verifyUserPassword(user, rawPassword)
    if (!verification.valid) {
      return { success: false, error: 'auth.invalidCredentials' }
    }

    // Automatically upgrade legacy unsalted SHA-256 credentials to salted PBKDF2-HMAC-SHA256
    if (verification.needsUpgrade) {
      const upgradedSec = await createSaltedPasswordPayload(rawPassword)
      user = { ...user, ...upgradedSec }
      const updatedUsers = [...users]
      updatedUsers[idx] = user
      safeStorageSet(USERS_STORAGE_KEY, JSON.stringify(updatedUsers))
      setUsers(updatedUsers)
    }

    persistSession(user)
    setCurrentUser(user)
    return { success: true }
  }

  const register = async (
    name: string,
    email: string,
    rawPassword: string
  ): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = email.trim().toLowerCase()
    const emailExists = users.some((u) => u.email.toLowerCase() === cleanEmail)
    if (emailExists) {
      return { success: false, error: 'Email already registered' }
    }

    const sec = await createSaltedPasswordPayload(rawPassword)
    const newUser: User = {
      id: Math.random().toString(36).substring(2, 11),
      name: name.trim(),
      email: cleanEmail,
      ...sec,
      role: 'user',
      createdAt: new Date().toISOString(),
    }

    const updatedUsers = [...users, newUser]
    safeStorageSet(USERS_STORAGE_KEY, JSON.stringify(updatedUsers))
    setUsers(updatedUsers)

    persistSession(newUser)
    setCurrentUser(newUser)

    return { success: true }
  }

  const logout = () => {
    safeStorageRemove(SESSION_STORAGE_KEY)
    safeStorageRemove(SESSION_META_KEY)
    setCurrentUser(null)
  }

  const deleteUser = (userId: string): { success: boolean; error?: string } => {
    if (currentUser?.id === userId) {
      return { success: false, error: 'admin.cannotDeleteSelf' }
    }
    const target = users.find((u) => u.id === userId)
    if (target?.email.toLowerCase() === 'admin@curius.lol') {
      return { success: false, error: 'Cannot delete primary administrator account' }
    }

    const updatedUsers = users.filter((u) => u.id !== userId)
    safeStorageSet(USERS_STORAGE_KEY, JSON.stringify(updatedUsers))
    setUsers(updatedUsers)
    return { success: true }
  }

  const updateUserRole = (
    userId: string,
    role: UserRole
  ): { success: boolean; error?: string } => {
    if (!canAccessAdminPanel(currentUser?.role, currentUser?.email)) {
      return { success: false, error: 'Administrator permission required' }
    }
    if (currentUser?.id === userId) {
      return { success: false, error: 'Cannot change your own role' }
    }
    const target = users.find((u) => u.id === userId)
    if (!target) {
      return { success: false, error: 'User not found' }
    }
    if (target.email.toLowerCase() === 'admin@curius.lol') {
      return { success: false, error: 'Cannot modify primary administrator role' }
    }

    const updatedUsers = users.map((u) => (u.id === userId ? { ...u, role } : u))
    safeStorageSet(USERS_STORAGE_KEY, JSON.stringify(updatedUsers))
    setUsers(updatedUsers)
    return { success: true }
  }

  const isAdmin = (): boolean => {
    return canAccessAdminPanel(currentUser?.role, currentUser?.email)
  }

  const isArbiter = (): boolean => {
    return canAccessArbiterTools(currentUser?.role, currentUser?.email)
  }

  return {
    currentUser,
    users,
    isInitialized,
    login,
    register,
    logout,
    deleteUser,
    updateUserRole,
    isAdmin,
    isArbiter,
  }
}
