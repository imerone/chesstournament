import React, { useState } from 'react'
import { ChevronDown, ChevronRight, Layers, User } from 'lucide-react'
import type { PublicPlayerProfile } from '../../lib/spectatorDisplay'
import { formatCriterionValue, getRoundVisualMeta, type SpectatorTranslations } from './spectatorHelpers'

interface RoundTimelineHistoryProps {
  player: PublicPlayerProfile
  accentHex: string
  noRoundYetText: string
  sp: SpectatorTranslations
  onSelectOpponent: (opponentCode: string) => void
}

/**
 * Vertical timeline + smooth expandable accordion cards for every round played/paired.
 */
export const RoundTimelineHistory: React.FC<RoundTimelineHistoryProps> = ({
  player,
  accentHex,
  noRoundYetText,
  sp,
  onSelectOpponent,
}) => {
  const [expandedRound, setExpandedRound] = useState<number | null>(null)
  const history = player.roundsHistory || []

  return (
    <section className="sp-card" data-testid="spectator-history-table" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <h3 className="sp-section-title">
          <Layers size={16} style={{ color: accentHex }} />
          {sp.roundHistory}
        </h3>

        {player.colorSequence.length > 0 && (
          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
            {player.colorSequence.map((c, idx) => (
              <span
                key={idx}
                className="sp-tabular"
                title={`R${idx + 1}: ${c}`}
                style={{
                  minWidth: '24px',
                  height: '22px',
                  padding: '0 5px',
                  borderRadius: '6px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '10px',
                  fontWeight: 800,
                  border: '1px solid var(--border-color)',
                  backgroundColor: c === 'W' ? '#ffffff' : c === 'B' ? '#1e293b' : 'var(--bg-elevated)',
                  color: c === 'W' ? '#0f172a' : c === 'B' ? '#f8fafc' : 'var(--text-tertiary)',
                }}
              >
                {c}
              </span>
            ))}
          </div>
        )}
      </div>

      {history.length === 0 ? (
        <div style={{ fontSize: '13px', color: 'var(--text-secondary)', padding: '12px 0' }}>{noRoundYetText}</div>
      ) : (
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {history.map((h) => {
            const visual = getRoundVisualMeta(h, sp)
            const isOpen = expandedRound === h.roundNumber

            return (
              <div
                key={`${h.roundNumber}-${h.boardNumber}`}
                className="sp-round-card"
                data-testid={`round-history-card-${h.roundNumber}`}
                style={{ borderLeft: `3.5px solid ${visual.dotColor}` }}
              >
                <button
                  type="button"
                  className="sp-round-trigger"
                  aria-expanded={isOpen}
                  data-testid={`round-history-toggle-${h.roundNumber}`}
                  onClick={() => setExpandedRound(isOpen ? null : h.roundNumber)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                    <div
                      className="sp-tabular"
                      style={{
                        minWidth: '34px',
                        height: '32px',
                        borderRadius: '8px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '12px',
                        fontWeight: 800,
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-color)',
                        color: 'var(--text-primary)',
                        flexShrink: 0,
                      }}
                    >
                      R{h.roundNumber}
                    </div>

                    <span
                      style={{
                        padding: '3px 7px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 800,
                        border: '1px solid var(--border-color)',
                        backgroundColor:
                          h.color === 'W' ? '#ffffff' : h.color === 'B' ? '#1e293b' : 'var(--info-light)',
                        color: h.color === 'W' ? '#0f172a' : h.color === 'B' ? '#f8fafc' : 'var(--info)',
                        flexShrink: 0,
                      }}
                    >
                      {h.color === 'W' ? sp.whitePiece[0] : h.color === 'B' ? sp.blackPiece[0] : sp.byeLabel}
                    </span>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '14px',
                          color: 'var(--text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {h.opponentName}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {h.opponentRankLabelAtRound && (
                          <span className="sp-tabular">
                            {sp.oppRankBefore}: #{h.opponentRankLabelAtRound}
                          </span>
                        )}
                        {h.opponentRating !== null && (
                          <span className="sp-tabular">Elo {h.opponentRating}</span>
                        )}
                        <span className="sp-tabular">
                          {sp.boardPrefix} {h.boardNumber}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    <span
                      style={{
                        padding: '3px 8px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: 800,
                        backgroundColor: visual.bg,
                        color: visual.fg,
                        border: `1px solid ${visual.border}`,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {visual.label}
                    </span>
                    <span className="sp-tabular" style={{ minWidth: '28px', textAlign: 'right', fontWeight: 800, fontSize: '14px', color: accentHex }}>
                      {h.isPending ? '—' : `+${formatCriterionValue(h.pointsEarned)}`}
                    </span>
                    <ChevronDown
                      size={16}
                      style={{
                        color: 'var(--text-tertiary)',
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 180ms ease',
                      }}
                    />
                  </div>
                </button>

                <div className={`sp-accordion-panel ${isOpen ? 'open' : ''}`} data-testid={`round-history-details-${h.roundNumber}`}>
                  <div className="sp-accordion-inner">
                    <div
                      style={{
                        padding: '0 12px 12px',
                        paddingTop: '8px',
                        borderTop: '1px solid var(--border-light)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        fontSize: '12px',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                        <span>
                          <strong>{sp.result}:</strong> {h.result || sp.pendingTag}
                        </span>
                        <span>
                          <strong>{sp.color}:</strong>{' '}
                          {h.color === 'W' ? sp.whitePiece : h.color === 'B' ? sp.blackPiece : sp.byeLabel}
                        </span>
                        <span>
                          <strong>{sp.board}:</strong> #{h.boardNumber}
                        </span>
                        {h.opponentRankLabelAtRound && (
                          <span>
                            <strong>{sp.oppRankBefore}:</strong> #{h.opponentRankLabelAtRound}
                          </span>
                        )}
                      </div>

                      {h.opponentCode && (
                        <div>
                          <button
                            type="button"
                            onClick={() => onSelectOpponent(h.opponentCode!)}
                            className="btn btn-secondary btn-sm"
                            data-testid={`round-opponent-link-${h.roundNumber}`}
                            style={{ minHeight: '36px' }}
                          >
                            <User size={13} />
                            {sp.viewOpponentProfile}
                            <ChevronRight size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
