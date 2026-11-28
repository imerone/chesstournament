import React from 'react'
import { ArrowDown, ArrowUp, ChevronRight, HelpCircle, Scale } from 'lucide-react'
import type { PublicNeighborComparison, PublicPlayerProfile, PublicRankingCriterionId } from '../../lib/spectatorDisplay'
import {
  formatCriterionValue,
  getCriterionLabel,
  getUnavailableReasonLabel,
  type SpectatorTranslations,
} from './spectatorHelpers'

interface PositionExplanationCardProps {
  player: PublicPlayerProfile
  allPlayers: PublicPlayerProfile[]
  rankingCriteria: PublicRankingCriterionId[]
  accentHex: string
  sp: SpectatorTranslations
  onSelectPlayer: (playerCode: string) => void
}

function renderComparisonSentence(
  comp: PublicNeighborComparison,
  direction: 'above' | 'below',
  sp: SpectatorTranslations
): string {
  if (comp.tiedAllCriteria || !comp.separatedByCriterion) {
    return `${sp.tiedAllMessage} (#${comp.targetRankLabel} ${comp.targetName})`
  }
  const critName = getCriterionLabel(comp.separatedByCriterion, sp)
  const myStr = formatCriterionValue(comp.myValue, comp.separatedByCriterion)
  const theirStr = formatCriterionValue(comp.targetValue, comp.separatedByCriterion)
  const diff =
    comp.myValue !== null && comp.targetValue !== null
      ? formatCriterionValue(Math.abs(comp.myValue - comp.targetValue), comp.separatedByCriterion)
      : null

  const leadLabel = comp.separatedByCriterion === 'points' ? sp.separatedByPoints : `${sp.separatedByTiebreak}: ${critName}`
  const dirLabel = direction === 'above' ? sp.aboveComparison : sp.belowComparison
  return `${dirLabel} #${comp.targetRankLabel} ${comp.targetName} — ${leadLabel} (${myStr} vs ${theirStr}${diff ? `, Δ ${diff}` : ''})`
}

/**
 * Authoritative "Why this position?" explanation powered strictly by the tournament's
 * real ranking configuration and standings engine results.
 */
export const PositionExplanationCard: React.FC<PositionExplanationCardProps> = ({
  player,
  allPlayers,
  rankingCriteria,
  accentHex,
  sp,
  onSelectPlayer,
}) => {
  const explanation = player.positionExplanation
  const playerIdx = allPlayers.findIndex((p) => p.playerCode === player.playerCode)
  const nearbySlice =
    playerIdx >= 0
      ? allPlayers.slice(Math.max(0, playerIdx - 1), Math.min(allPlayers.length, playerIdx + 2))
      : [player]

  return (
    <section className="sp-card" data-testid="why-this-position-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <h3 className="sp-section-title">
          <HelpCircle size={16} style={{ color: accentHex }} />
          {sp.whyThisPosition}
        </h3>
        <span
          className="sp-tabular"
          style={{
            fontSize: '12px',
            fontWeight: 800,
            padding: '3px 10px',
            borderRadius: '999px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border-color)',
            color: accentHex,
          }}
        >
          #{player.rankLabel} • {formatCriterionValue(player.points, 'points')} {sp.points}
        </span>
      </div>

      {/* Exact comparison explanations vs immediately above & below */}
      {(explanation.above || explanation.below) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {explanation.above && (
            <div
              data-testid="position-compare-above"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '9px 11px',
                borderRadius: '10px',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-light)',
                fontSize: '12px',
                lineHeight: 1.45,
              }}
            >
              <ArrowUp size={15} style={{ color: 'var(--text-tertiary)', flexShrink: 0, marginTop: '2px' }} />
              <span>{renderComparisonSentence(explanation.above, 'above', sp)}</span>
            </div>
          )}

          {explanation.below && (
            <div
              data-testid="position-compare-below"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '9px 11px',
                borderRadius: '10px',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-light)',
                fontSize: '12px',
                lineHeight: 1.45,
              }}
            >
              <ArrowDown size={15} style={{ color: '#16a34a', flexShrink: 0, marginTop: '2px' }} />
              <span>{renderComparisonSentence(explanation.below, 'below', sp)}</span>
            </div>
          )}
        </div>
      )}

      {/* Active ranking criteria & player's exact values */}
      <div>
        <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-tertiary)', textTransform: 'uppercase', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
          <Scale size={12} /> {sp.primaryCriteria}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '6px' }}>
          {(explanation.criteriaValues || []).map((entry, idx) => (
            <div
              key={entry.criterion}
              data-testid={`criterion-pill-${entry.criterion}`}
              style={{
                padding: '8px 10px',
                borderRadius: '10px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
              }}
            >
              <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>
                {idx + 1}. {getCriterionLabel(entry.criterion, sp)}
              </span>
              {entry.available ? (
                <strong className="sp-tabular" style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {formatCriterionValue(entry.value, entry.criterion)}
                </strong>
              ) : (
                <span style={{ fontSize: '11px', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                  {getUnavailableReasonLabel(entry.unavailableReason, sp)}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Compact Nearby Standings Comparison Panel */}
      {nearbySlice.length > 1 && (
        <div>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-tertiary)', textTransform: 'uppercase', marginBottom: '6px' }}>
            {sp.nearbyStandings}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }} data-testid="nearby-standings-panel">
            {nearbySlice.map((row) => {
              const isMe = row.playerCode === player.playerCode
              const primaryTb = rankingCriteria[1]
              const primaryTbEntry = primaryTb
                ? row.positionExplanation?.criteriaValues.find((c) => c.criterion === primaryTb)
                : undefined
              return (
                <button
                  key={row.playerCode}
                  type="button"
                  disabled={isMe}
                  onClick={() => onSelectPlayer(row.playerCode)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    width: '100%',
                    padding: '8px 10px',
                    minHeight: '42px',
                    borderRadius: '10px',
                    border: `1.5px solid ${isMe ? accentHex : 'var(--border-color)'}`,
                    backgroundColor: isMe ? 'var(--brand-violet-subtle)' : 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    textAlign: 'left',
                    cursor: isMe ? 'default' : 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span
                      className="sp-tabular"
                      style={{
                        minWidth: '30px',
                        fontWeight: 800,
                        fontSize: '12px',
                        color: isMe ? accentHex : 'var(--text-secondary)',
                      }}
                    >
                      #{row.rankLabel}
                    </span>
                    <span style={{ fontWeight: isMe ? 800 : 600, fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {row.fullName}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    {primaryTbEntry?.available && (
                      <span className="sp-tabular" style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>
                        {formatCriterionValue(primaryTbEntry.value, primaryTb)}
                      </span>
                    )}
                    <span className="sp-tabular" style={{ fontWeight: 800, fontSize: '14px', color: isMe ? accentHex : 'var(--text-primary)' }}>
                      {formatCriterionValue(row.points, 'points')}
                    </span>
                    {!isMe && <ChevronRight size={14} style={{ color: 'var(--text-tertiary)' }} />}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
