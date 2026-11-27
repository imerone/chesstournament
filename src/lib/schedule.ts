// ============================================================================
// SCHEDULE CONFLICT & DEADLINE MODULE — Curius v3.0
// ============================================================================
// Detects administrative scheduling conflicts without altering published times,
// and tracks registration deadline status accurately.
// ============================================================================

import type { RegistrationConfig, ScheduleConflict, ScheduleEvent } from '../types'

/**
 * Parse an "HH:mm" time string into minutes since midnight.
 * Returns null if the format is invalid.
 */
export function parseTimeToMinutes(timeStr: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec((timeStr || '').trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null
  return hours * 60 + minutes
}

/**
 * Detect overlapping or inverted schedule intervals.
 * Never mutates or silently changes the schedule events.
 */
export function detectScheduleConflicts(events: ScheduleEvent[]): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = []
  if (!events || events.length === 0) return conflicts

  const parsed = events.map((ev) => ({
    ev,
    start: parseTimeToMinutes(ev.startTime),
    end: parseTimeToMinutes(ev.endTime),
  }))

  // Check invalid/inverted single events
  for (const item of parsed) {
    if (item.start === null || item.end === null) {
      conflicts.push({
        eventAId: item.ev.id,
        eventBId: item.ev.id,
        eventATitle: item.ev.title,
        eventBTitle: item.ev.title,
        message: `Invalid time format in "${item.ev.title}" (${item.ev.startTime}–${item.ev.endTime}).`,
        severity: 'error',
      })
    } else if (item.end <= item.start) {
      conflicts.push({
        eventAId: item.ev.id,
        eventBId: item.ev.id,
        eventATitle: item.ev.title,
        eventBTitle: item.ev.title,
        message: `End time must be after start time for "${item.ev.title}" (${item.ev.startTime}–${item.ev.endTime}).`,
        severity: 'error',
      })
    }
  }

  // Pairwise overlap detection
  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      const a = parsed[i]
      const b = parsed[j]
      if (a.start === null || a.end === null || b.start === null || b.end === null) continue
      if (a.end <= a.start || b.end <= b.start) continue

      // Overlap if startA < endB && startB < endA
      if (a.start < b.end && b.start < a.end) {
        const overlapStart = Math.max(a.start, b.start)
        const overlapEnd = Math.min(a.end, b.end)
        const overlapMins = overlapEnd - overlapStart
        conflicts.push({
          eventAId: a.ev.id,
          eventBId: b.ev.id,
          eventATitle: a.ev.title,
          eventBTitle: b.ev.title,
          message: `Scheduling conflict (${overlapMins} min overlap): "${a.ev.title}" (${a.ev.startTime}–${a.ev.endTime}) overlaps with "${b.ev.title}" (${b.ev.startTime}–${b.ev.endTime}).`,
          severity: 'warning',
        })
      }
    }
  }

  return conflicts
}

export interface RegistrationDeadlineStatus {
  hasDeadline: boolean
  deadlineDate: Date | null
  isPastDeadline: boolean
  isEffectivelyLocked: boolean
  minutesRemaining: number | null
  warningMessage: string | null
}

/**
 * Evaluate registration deadline status relative to `now` (defaults to current time).
 */
export function getRegistrationDeadlineStatus(
  config?: RegistrationConfig,
  now: Date = new Date()
): RegistrationDeadlineStatus {
  if (!config || !config.deadline) {
    return {
      hasDeadline: false,
      deadlineDate: null,
      isPastDeadline: false,
      isEffectivelyLocked: Boolean(config?.locked),
      minutesRemaining: null,
      warningMessage: null,
    }
  }

  const deadlineDate = new Date(config.deadline)
  if (Number.isNaN(deadlineDate.getTime())) {
    return {
      hasDeadline: true,
      deadlineDate: null,
      isPastDeadline: false,
      isEffectivelyLocked: Boolean(config.locked),
      minutesRemaining: null,
      warningMessage: `Invalid registration deadline timestamp: ${config.deadline}`,
    }
  }

  const diffMs = deadlineDate.getTime() - now.getTime()
  const isPastDeadline = diffMs <= 0
  const minutesRemaining = Math.round(diffMs / 60000)
  const isEffectivelyLocked = config.locked || isPastDeadline

  let warningMessage: string | null = null
  if (isPastDeadline) {
    warningMessage = `Registration deadline (${config.deadline.replace('T', ' ').slice(0, 16)}) has passed. New registrations require authorized arbiter/admin override.`
  } else if (minutesRemaining <= 60) {
    warningMessage = `Registration closes in ${minutesRemaining} minute(s).`
  }

  return {
    hasDeadline: true,
    deadlineDate,
    isPastDeadline,
    isEffectivelyLocked,
    minutesRemaining,
    warningMessage,
  }
}
