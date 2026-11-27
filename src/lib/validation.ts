// ============================================================================
// PRE-LAUNCH TOURNAMENT VALIDATION ENGINE — Curius v3.0
// ============================================================================
// Performs comprehensive validation before launching a tournament:
// - Missing required settings & arbiter details
// - Invalid round / pairing configuration
// - Insufficient participants / teams
// - Category eligibility & female minimum prize thresholds
// - Registration deadline status
// - Schedule overlap conflicts
// ============================================================================

import type { Participant, Player, Team, Tournament, TournamentInput } from '../types'
import { detectScheduleConflicts, getRegistrationDeadlineStatus } from './schedule'

export interface ValidationIssue {
  code: string
  severity: 'error' | 'warning' | 'info'
  field?: string
  message: string
}

export interface PreLaunchValidationReport {
  canLaunch: boolean
  criticalErrors: ValidationIssue[]
  warnings: ValidationIssue[]
  info: ValidationIssue[]
  summary: {
    activeParticipantsCount: number
    checkedInCount: number
    eligibleVerifiedCount: number
    pendingVerificationCount: number
    womenCount: number
    menCount: number
    scheduleConflictsCount: number
  }
}

export function validateTournamentPreLaunch(
  tournament: Pick<
    Tournament | TournamentInput,
    | 'name'
    | 'venue'
    | 'arbiter'
    | 'organization'
    | 'date'
    | 'tournamentType'
    | 'format'
    | 'teamIds'
    | 'participantIds'
    | 'swiss'
    | 'roundRobinConfig'
    | 'knockoutConfig'
    | 'customConfig'
    | 'regulations'
  >,
  participants: Participant[] = [],
  teams: Team[] = [],
  players: Player[] = [],
  now: Date = new Date()
): PreLaunchValidationReport {
  const criticalErrors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []
  const info: ValidationIssue[] = []

  const tType = tournament.tournamentType || 'team'
  const format = tournament.format || 'round_robin'

  // 1. Metadata & Arbiter Checks
  if (!tournament.name?.trim()) {
    criticalErrors.push({
      code: 'MISSING_NAME',
      severity: 'error',
      field: 'name',
      message: 'Tournament name is required.',
    })
  }
  if (!tournament.venue?.trim()) {
    criticalErrors.push({
      code: 'MISSING_VENUE',
      severity: 'error',
      field: 'venue',
      message: 'Tournament venue is required.',
    })
  }
  if (!tournament.date?.trim()) {
    criticalErrors.push({
      code: 'MISSING_DATE',
      severity: 'error',
      field: 'date',
      message: 'Tournament date is required.',
    })
  }
  if (!tournament.arbiter?.trim()) {
    criticalErrors.push({
      code: 'MISSING_ARBITER',
      severity: 'error',
      field: 'arbiter',
      message: 'Chief Arbiter name is required before launch.',
    })
  }
  if (!tournament.organization?.trim()) {
    warnings.push({
      code: 'MISSING_ORGANIZATION',
      severity: 'warning',
      field: 'organization',
      message: 'Organizer / institution name is not specified.',
    })
  }

  // 2. Participant / Team Counts & Eligibility
  let activeParticipantsCount = 0
  let checkedInCount = 0
  let eligibleVerifiedCount = 0
  let pendingVerificationCount = 0
  let womenCount = 0
  let menCount = 0

  if (tType === 'individual') {
    const selectedIds = new Set(tournament.participantIds || [])
    const tournamentParticipants = participants.filter((p) => selectedIds.has(p.id))
    const active = tournamentParticipants.filter(
      (p) => p.registrationStatus !== 'withdrawn' && p.registrationStatus !== 'disqualified'
    )

    activeParticipantsCount = active.length
    checkedInCount = active.filter((p) => p.checkedIn).length
    eligibleVerifiedCount = active.filter((p) => p.eligibilityStatus === 'verified').length
    pendingVerificationCount = active.filter((p) => p.eligibilityStatus === 'pending').length
    const ineligibleCount = active.filter((p) => p.eligibilityStatus === 'ineligible').length

    womenCount = active.filter((p) => p.gender === 'female').length
    menCount = active.filter((p) => p.gender === 'male').length
    const unspecifiedGenderCount = active.filter(
      (p) => p.gender === 'unspecified' || !p.gender
    ).length

    if (active.length < 2) {
      criticalErrors.push({
        code: 'INSUFFICIENT_PARTICIPANTS',
        severity: 'error',
        field: 'participantIds',
        message: `At least 2 active participants are required (currently ${active.length}).`,
      })
    }

    if (ineligibleCount > 0) {
      criticalErrors.push({
        code: 'INELIGIBLE_PARTICIPANTS_INCLUDED',
        severity: 'error',
        field: 'participantIds',
        message: `${ineligibleCount} participant(s) marked ineligible are still active in the roster.`,
      })
    }

    if (pendingVerificationCount > 0) {
      warnings.push({
        code: 'PENDING_ELIGIBILITY',
        severity: 'warning',
        message: `${pendingVerificationCount} participant(s) still have pending eligibility verification.`,
      })
    }

    if (active.length >= 2 && checkedInCount < active.length) {
      warnings.push({
        code: 'PARTICIPANTS_NOT_CHECKED_IN',
        severity: 'warning',
        message: `${active.length - checkedInCount} of ${active.length} active participants are not checked in yet.`,
      })
    }

    // Check academic year eligibility rule if configured
    const eligibleYears = tournament.regulations?.categories?.eligibleAcademicYears
    if (eligibleYears && eligibleYears.length > 0) {
      const yearMismatches = active.filter(
        (p) => p.academicYear !== undefined && p.academicYear !== '' && !eligibleYears.includes(Number(p.academicYear))
      )
      if (yearMismatches.length > 0) {
        criticalErrors.push({
          code: 'ACADEMIC_YEAR_ELIGIBILITY_MISMATCH',
          severity: 'error',
          message: `${yearMismatches.length} participant(s) do not match eligible academic year (${eligibleYears.join(', ')}).`,
        })
      }
    }

    // Category checks
    const catRules = tournament.regulations?.categories
    if (catRules?.separateMenAndWomen) {
      if (unspecifiedGenderCount > 0) {
        warnings.push({
          code: 'UNSPECIFIED_GENDER_CATEGORY',
          severity: 'warning',
          message: `${unspecifiedGenderCount} participant(s) have unspecified gender/category. Gender must be explicitly set.`,
        })
      }
      const minWomen = catRules.minFemaleParticipantsForPrizes ?? 3
      if (womenCount > 0 && womenCount < minWomen) {
        warnings.push({
          code: 'INSUFFICIENT_FEMALE_FOR_PRIZES',
          severity: 'warning',
          message: `Only ${womenCount} female participant(s) registered (minimum ${minWomen} required for separate female prizes under regulation).`,
        })
      } else if (womenCount === 0 && active.length >= 2) {
        info.push({
          code: 'NO_FEMALE_PARTICIPANTS',
          severity: 'info',
          message: `0 female participants registered; female prize classification will not be awarded.`,
        })
      }
    }
  } else {
    // Team Tournament checks
    const selectedTeamIds = new Set(tournament.teamIds || [])
    const tournamentTeams = teams.filter((t) => selectedTeamIds.has(t.id))
    activeParticipantsCount = tournamentTeams.length

    if (tournamentTeams.length < 2) {
      criticalErrors.push({
        code: 'INSUFFICIENT_TEAMS',
        severity: 'error',
        field: 'teamIds',
        message: `At least 2 teams are required (currently ${tournamentTeams.length}).`,
      })
    }

    const emptyTeams = tournamentTeams.filter(
      (team) => !players.some((p) => p.teamId === team.id)
    )
    if (emptyTeams.length > 0) {
      warnings.push({
        code: 'EMPTY_TEAM_ROSTERS',
        severity: 'warning',
        message: `${emptyTeams.length} selected team(s) have no assigned players (${emptyTeams.map((t) => t.code).join(', ')}).`,
      })
    }
  }

  // 3. Format & Pairing Config Checks
  if (format === 'swiss') {
    const swiss = tournament.swiss
    if (!swiss) {
      criticalErrors.push({
        code: 'MISSING_SWISS_CONFIG',
        severity: 'error',
        field: 'swiss',
        message: 'Swiss configuration is missing.',
      })
    } else {
      if (!swiss.rounds || swiss.rounds < 1) {
        criticalErrors.push({
          code: 'INVALID_SWISS_ROUNDS',
          severity: 'error',
          field: 'swiss.rounds',
          message: 'Swiss tournament requires at least 1 round.',
        })
      }
      const entityCount = tType === 'individual' ? activeParticipantsCount : (tournament.teamIds?.length || 0)
      if (entityCount >= 2 && swiss.rounds >= entityCount && swiss.avoidRematches) {
        warnings.push({
          code: 'SWISS_ROUNDS_EXCEED_CAPACITY',
          severity: 'warning',
          field: 'swiss.rounds',
          message: `${swiss.rounds} Swiss rounds with ${entityCount} participants may force rematches (max unique rounds without rematches is ${entityCount % 2 === 0 ? entityCount - 1 : entityCount}).`,
        })
      }
      if (!swiss.tiebreakOrder || swiss.tiebreakOrder.length === 0) {
        warnings.push({
          code: 'NO_TIEBREAKS_CONFIGURED',
          severity: 'warning',
          message: 'No Swiss tiebreak order is configured.',
        })
      }
    }
  } else if (format === 'custom') {
    const defs = tournament.customConfig?.roundDefinitions || []
    if (defs.length === 0) {
      warnings.push({
        code: 'EMPTY_CUSTOM_PAIRINGS',
        severity: 'warning',
        message: 'No custom round pairings defined yet.',
      })
    }
  }

  // 4. Registration Deadline & Schedule Conflicts
  const regStatus = getRegistrationDeadlineStatus(tournament.regulations?.registration, now)
  if (regStatus.warningMessage) {
    warnings.push({
      code: regStatus.isPastDeadline ? 'REGISTRATION_DEADLINE_PASSED' : 'REGISTRATION_CLOSING_SOON',
      severity: 'warning',
      field: 'regulations.registration.deadline',
      message: regStatus.warningMessage,
    })
  }

  const scheduleConflicts = detectScheduleConflicts(tournament.regulations?.schedule || [])
  for (const conflict of scheduleConflicts) {
    if (conflict.severity === 'error') {
      criticalErrors.push({
        code: 'INVALID_SCHEDULE_TIME',
        severity: 'error',
        field: 'regulations.schedule',
        message: conflict.message,
      })
    } else {
      warnings.push({
        code: 'SCHEDULE_CONFLICT',
        severity: 'warning',
        field: 'regulations.schedule',
        message: conflict.message,
      })
    }
  }

  if (tournament.regulations?.officialPairingSoftware === 'Sevilla') {
    info.push({
      code: 'SEVILLA_REGULATION_NOTE',
      severity: 'info',
      message:
        'Official regulation specifies Sevilla pairing software. Curius internal Dutch engine is independent; use Pairing Import/Override if synchronizing directly from Sevilla.',
    })
  }

  return {
    canLaunch: criticalErrors.length === 0,
    criticalErrors,
    warnings,
    info,
    summary: {
      activeParticipantsCount,
      checkedInCount,
      eligibleVerifiedCount,
      pendingVerificationCount,
      womenCount,
      menCount,
      scheduleConflictsCount: scheduleConflicts.length,
    },
  }
}
