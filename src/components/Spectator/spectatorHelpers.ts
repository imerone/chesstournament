import type { PublicPlayerRoundHistory, PublicRankingCriterionId } from '../../lib/spectatorDisplay'
import type { en } from '../../i18n/en'

export type SpectatorTranslations = (typeof en)['v3']['spectator']

/**
 * Resolves a human-readable localized label for a configured ranking criterion.
 */
export function getCriterionLabel(criterion: PublicRankingCriterionId, sp: SpectatorTranslations): string {
  switch (criterion) {
    case 'points':
      return sp.criterion_points
    case 'buchholz_cut1':
      return sp.criterion_buchholz_cut1
    case 'buchholz':
      return sp.criterion_buchholz
    case 'wins':
      return sp.criterion_wins
    case 'direct_encounter':
      return sp.criterion_direct_encounter
    case 'drawing_of_lots':
      return sp.criterion_drawing_of_lots
    case 'median_buchholz':
      return sp.criterion_median_buchholz
    case 'sonneborn_berger':
      return sp.criterion_sonneborn_berger
    case 'cumulative':
      return sp.criterion_cumulative
    case 'tb_desk':
      return sp.criterion_tb_desk
    case 'tb_black':
      return sp.criterion_tb_black
  }
}

/**
 * Formats criterion numbers cleanly (integers exact, tiebreak floats up to 2 decimals).
 */
export function formatCriterionValue(value: number | null, criterion?: PublicRankingCriterionId): string {
  if (value === null || Number.isNaN(value)) return '—'
  if (criterion === 'wins' || criterion === 'drawing_of_lots') return String(Math.round(value))
  if (Math.abs(value - Math.round(value)) < 1e-6) return String(Math.round(value))
  return value.toFixed(2).replace(/0$/, '')
}

export function getUnavailableReasonLabel(
  reason: 'not_all_met' | 'not_recorded' | 'not_supported' | undefined,
  sp: SpectatorTranslations
): string {
  if (reason === 'not_all_met') return sp.unavailableNotAllMet
  if (reason === 'not_recorded') return sp.unavailableNotRecorded
  if (reason === 'not_supported') return sp.unavailableNotSupported
  return sp.unavailableCriterion
}

export interface RoundVisualMeta {
  outcome: 'win' | 'draw' | 'loss' | 'bye' | 'pending' | 'unplayed'
  label: string
  bg: string
  fg: string
  border: string
  dotColor: string
}

/**
 * Maps a single player's round result into consistent accessible semantic styling.
 */
export function getRoundVisualMeta(h: PublicPlayerRoundHistory, sp: SpectatorTranslations): RoundVisualMeta {
  if (h.isPending || h.result === null) {
    return {
      outcome: 'pending',
      label: sp.pendingTag,
      bg: 'var(--bg-surface)',
      fg: 'var(--text-tertiary)',
      border: 'var(--border-color)',
      dotColor: '#9ca3af',
    }
  }
  if (h.isBye) {
    return {
      outcome: 'bye',
      label: sp.byeLabel,
      bg: 'var(--info-light)',
      fg: 'var(--info)',
      border: 'rgba(37, 99, 235, 0.25)',
      dotColor: '#2563eb',
    }
  }
  if (h.isUnplayed || h.result === 'UNPLAYED') {
    return {
      outcome: 'unplayed',
      label: sp.unplayedTag,
      bg: 'var(--bg-surface)',
      fg: 'var(--text-tertiary)',
      border: 'var(--border-color)',
      dotColor: '#9ca3af',
    }
  }
  if (h.result === '0.5-0.5') {
    return {
      outcome: 'draw',
      label: sp.drawOutcome,
      bg: 'var(--bg-surface)',
      fg: 'var(--text-secondary)',
      border: 'var(--border-color)',
      dotColor: '#64748b',
    }
  }
  const wonByColor =
    (h.color === 'W' && (h.result === '1-0' || h.result === '1-0F')) ||
    (h.color === 'B' && (h.result === '0-1' || h.result === '0-1F'))
  if (wonByColor) {
    return {
      outcome: 'win',
      label: h.isForfeit ? `${sp.winOutcome} (${sp.forfeitTag})` : sp.winOutcome,
      bg: 'var(--success-light)',
      fg: 'var(--success)',
      border: 'rgba(22, 163, 74, 0.28)',
      dotColor: '#16a34a',
    }
  }
  return {
    outcome: 'loss',
    label: h.isForfeit ? `${sp.lossOutcome} (${sp.forfeitTag})` : sp.lossOutcome,
    bg: 'var(--error-light)',
    fg: 'var(--error)',
    border: 'rgba(239, 68, 68, 0.28)',
    dotColor: '#ef4444',
  }
}
