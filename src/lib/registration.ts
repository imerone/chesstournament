// ============================================================================
// REGISTRATION DASHBOARD, ELIGIBILITY & DUPLICATE UTILITIES — Curius v3.0
// ============================================================================

import type {
  CategoryRulesConfig,
  Participant,
  ParticipantInput,
  RegistrationConfig,
} from '../types'
import { getRegistrationDeadlineStatus } from './schedule'

export interface RegistrationDashboardStats {
  totalRegistered: number
  activeCount: number
  checkedIn: number
  notCheckedIn: number
  eligibleVerified: number
  pendingVerification: number
  ineligible: number
  withdrawn: number
  menCount: number
  womenCount: number
  otherGenderCount: number
  unspecifiedGenderCount: number
  checkInProgressPct: number
  femalePrizesEligible: boolean
  minFemaleRequired: number
}

export function computeRegistrationStats(
  participants: Participant[],
  categories?: CategoryRulesConfig
): RegistrationDashboardStats {
  const totalRegistered = participants.length
  const withdrawn = participants.filter(
    (p) => p.registrationStatus === 'withdrawn' || p.registrationStatus === 'disqualified'
  ).length
  const active = participants.filter(
    (p) => p.registrationStatus !== 'withdrawn' && p.registrationStatus !== 'disqualified'
  )

  const checkedIn = active.filter((p) => p.checkedIn).length
  const notCheckedIn = active.length - checkedIn
  const eligibleVerified = active.filter((p) => p.eligibilityStatus === 'verified').length
  const pendingVerification = active.filter((p) => p.eligibilityStatus === 'pending').length
  const ineligible = active.filter((p) => p.eligibilityStatus === 'ineligible').length

  const menCount = active.filter((p) => p.gender === 'male').length
  const womenCount = active.filter((p) => p.gender === 'female').length
  const otherGenderCount = active.filter((p) => p.gender === 'other').length
  const unspecifiedGenderCount = active.filter((p) => p.gender === 'unspecified' || !p.gender).length

  const checkInProgressPct =
    active.length > 0 ? Math.round((checkedIn / active.length) * 100) : 0
  const minFemaleRequired = categories?.minFemaleParticipantsForPrizes ?? 3
  const femalePrizesEligible = womenCount >= minFemaleRequired

  return {
    totalRegistered,
    activeCount: active.length,
    checkedIn,
    notCheckedIn,
    eligibleVerified,
    pendingVerification,
    ineligible,
    withdrawn,
    menCount,
    womenCount,
    otherGenderCount,
    unspecifiedGenderCount,
    checkInProgressPct,
    femalePrizesEligible,
    minFemaleRequired,
  }
}

export interface DuplicateMatch {
  participant: Participant
  reason: string
}

export function detectDuplicateParticipant(
  candidate: Pick<ParticipantInput, 'fullName' | 'studentId' | 'email'>,
  existing: Participant[],
  excludeId?: string
): DuplicateMatch | null {
  const normName = candidate.fullName.trim().toLowerCase()
  const normSid = candidate.studentId?.trim().toLowerCase()
  const normEmail = candidate.email?.trim().toLowerCase()

  for (const p of existing) {
    if (excludeId && p.id === excludeId) continue
    if (normSid && p.studentId && p.studentId.trim().toLowerCase() === normSid) {
      return { participant: p, reason: `Student ID "${candidate.studentId}" already registered.` }
    }
    if (normEmail && p.email && p.email.trim().toLowerCase() === normEmail) {
      return { participant: p, reason: `Email "${candidate.email}" already registered.` }
    }
    if (normName && p.fullName.trim().toLowerCase() === normName) {
      return { participant: p, reason: `Participant "${candidate.fullName}" already registered.` }
    }
  }
  return null
}

export function evaluateRegistrationPermission(
  registrationConfig: RegistrationConfig | undefined,
  userRole: string,
  now: Date = new Date()
): {
  canRegisterDirectly: boolean
  canRegisterWithOverride: boolean
  isLocked: boolean
  message: string | null
} {
  const status = getRegistrationDeadlineStatus(registrationConfig, now)
  if (!status.isEffectivelyLocked) {
    return {
      canRegisterDirectly: true,
      canRegisterWithOverride: true,
      isLocked: false,
      message: status.warningMessage,
    }
  }

  const isAuthorized = userRole === 'admin' || userRole === 'arbiter'
  const allowOverride = registrationConfig?.allowManualOverrideAfterDeadline !== false

  return {
    canRegisterDirectly: false,
    canRegisterWithOverride: isAuthorized && allowOverride,
    isLocked: true,
    message:
      status.warningMessage ||
      'Registration is locked. Authorized administrator or arbiter override is required.',
  }
}
