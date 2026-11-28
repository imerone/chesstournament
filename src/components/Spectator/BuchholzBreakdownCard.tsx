import React from 'react'
import { Calculator, User } from 'lucide-react'
import type { PublicPlayerProfile } from '../../lib/spectatorDisplay'
import { formatCriterionValue, getCriterionLabel, type SpectatorTranslations } from './spectatorHelpers'

interface BuchholzBreakdownCardProps {
  player: PublicPlayerProfile
  accentHex: string
  sp: SpectatorTranslations
  onSelectPlayer: (playerCode: string) => void
}

function fmtNum(n: number): string {
  return Number(n.toFixed(2)).toString()
}

/**
 * Authoritative, compact Buchholz calculation breakdown for Player Stats.
 * Displays complete Buchholz calculation data in a dense tabular layout:
 * opponent names, round numbers, game results, opponent final points,
 * contributed Buchholz points, Cut-1 indicators, full/Cut-1 calculation steps,
 * final standings score, and equal-point ranking comparison.
 */
export const BuchholzBreakdownCard: React.FC<BuchholzBreakdownCardProps> = ({
  player,
  accentHex,
  sp,
  onSelectPlayer,
}) => {
  const bh = player.buchholzBreakdown
  if (!bh) return null

  const hasEntries = bh.entries.length > 0
  const primaryLabel = getCriterionLabel(bh.primaryBuchholzCriterion, sp)
  const sumFormula = bh.entries.map((e) => fmtNum(e.buchholzContribution)).join(' + ')
  const showCut1Step =
    bh.entries.length > 1 &&
    (bh.primaryBuchholzCriterion === 'buchholz_cut1' || bh.buchholzCut1 !== bh.totalBuchholz)

  return (
    <section
      className="sp-card sp-card-compact"
      data-testid="buchholz-breakdown-card"
      style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
    >
      {/* Compact Header + Inline Mode/Scope Metadata */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '6px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', minWidth: 0 }}>
          <h3 className="sp-section-title" style={{ fontSize: '14px', lineHeight: 1.2 }}>
            <Calculator size={14} style={{ color: accentHex, flexShrink: 0 }} />
            {sp.buchholzBreakdownTitle}
          </h3>
          <span
            style={{
              fontSize: '10px',
              fontWeight: 600,
              padding: '1px 6px',
              borderRadius: '5px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-light)',
              color: 'var(--text-secondary)',
              lineHeight: 1.3,
            }}
          >
            {bh.unplayedMode === 'fide_virtual' ? sp.bhModeFideVirtual : sp.bhModeActualPoints}
          </span>
          {bh.scope === 'team' && (
            <span
              className="sp-tabular"
              style={{
                fontSize: '10px',
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: '5px',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-secondary)',
                lineHeight: 1.3,
              }}
            >
              {sp.bhTeamScopeLabel}: {bh.subjectName} (#{bh.subjectRankLabel} • {formatCriterionValue(bh.subjectPoints, 'points')} {sp.points})
            </span>
          )}
        </div>

        <span
          data-testid="buchholz-final-used-pill"
          className="sp-tabular"
          style={{
            fontSize: '11px',
            fontWeight: 800,
            padding: '2px 8px',
            borderRadius: '999px',
            backgroundColor: `${accentHex}16`,
            border: `1px solid ${accentHex}44`,
            color: accentHex,
            lineHeight: 1.3,
          }}
        >
          {primaryLabel}: {fmtNum(bh.finalBuchholzUsed)}
        </span>
      </div>

      {/* Dense Opponent-by-Opponent Table */}
      {!hasEntries ? (
        <div style={{ fontSize: '12px', color: 'var(--text-secondary)', padding: '4px 0' }}>
          {sp.bhNoOpponentsYet}
        </div>
      ) : (
        <table className="sp-bh-table" data-testid="buchholz-opponents-list">
          <thead>
            <tr>
              <th style={{ width: '28px' }}>{sp.round}</th>
              <th>{sp.opponent}</th>
              <th className="num" style={{ width: '58px' }}>{sp.bhOppFinalPtsCol}</th>
              <th className="num" style={{ width: '58px' }}>{sp.bhContribCol}</th>
            </tr>
          </thead>
          <tbody>
            {bh.entries.map((entry) => {
              const canClickOpponent = bh.scope === 'individual' && Boolean(entry.opponentCode)
              return (
                <tr
                  key={`${entry.roundNumber}-${entry.opponentCode || entry.opponentName}`}
                  data-testid={`buchholz-row-r${entry.roundNumber}`}
                  style={{
                    backgroundColor: entry.droppedInCut1 ? 'var(--bg-elevated)' : 'transparent',
                    opacity: entry.droppedInCut1 ? 0.75 : 1,
                  }}
                >
                  <td className="sp-tabular" style={{ fontWeight: 800, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                    R{entry.roundNumber}
                  </td>

                  <td style={{ wordBreak: 'break-word' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                      {canClickOpponent ? (
                        <button
                          type="button"
                          onClick={() => onSelectPlayer(entry.opponentCode!)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            margin: 0,
                            font: 'inherit',
                            fontWeight: 700,
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            textAlign: 'left',
                            wordBreak: 'break-word',
                          }}
                        >
                          <User size={10} style={{ color: accentHex, flexShrink: 0 }} />
                          <span>{entry.opponentName}</span>
                        </button>
                      ) : (
                        <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                          {entry.opponentName}
                        </span>
                      )}

                      {entry.result && (
                        <span
                          className="sp-tabular"
                          style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            color: 'var(--text-tertiary)',
                            padding: '0 4px',
                            borderRadius: '4px',
                            backgroundColor: 'var(--bg-elevated)',
                            border: '1px solid var(--border-light)',
                          }}
                        >
                          {entry.result}
                        </span>
                      )}

                      {entry.droppedInCut1 && (
                        <span
                          style={{
                            fontSize: '10px',
                            padding: '0 4px',
                            borderRadius: '4px',
                            backgroundColor: 'var(--warning-light)',
                            color: '#b45309',
                            fontWeight: 700,
                          }}
                        >
                          {sp.bhDroppedCut1Tag}
                        </span>
                      )}

                      {entry.isVirtualAdjustment && (
                        <span
                          style={{
                            fontSize: '10px',
                            padding: '0 4px',
                            borderRadius: '4px',
                            backgroundColor: 'var(--info-light)',
                            color: 'var(--info)',
                            fontWeight: 700,
                          }}
                        >
                          {sp.bhVirtualTag}
                        </span>
                      )}
                    </div>
                  </td>

                  <td
                    className="num sp-tabular"
                    data-testid={`buchholz-opp-pts-r${entry.roundNumber}`}
                    style={{ fontWeight: 600, color: 'var(--text-secondary)' }}
                  >
                    {entry.isBye ? '—' : fmtNum(entry.opponentFinalPoints)}
                  </td>

                  <td
                    className="num sp-tabular"
                    data-testid={`buchholz-contrib-r${entry.roundNumber}`}
                    style={{
                      fontWeight: 800,
                      color: entry.droppedInCut1 ? 'var(--text-tertiary)' : 'var(--text-primary)',
                      textDecoration: entry.droppedInCut1 ? 'line-through' : 'none',
                    }}
                  >
                    {fmtNum(entry.buchholzContribution)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {/* Compact Verifiable Calculation Summary */}
      {hasEntries && (
        <div
          data-testid="buchholz-formula-box"
          style={{
            padding: '6px 9px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            flexDirection: 'column',
            gap: '3px',
            fontSize: '11px',
            lineHeight: 1.3,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '6px', flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.bhTotalCalcLabel}:</span>
            <span className="sp-tabular" style={{ fontWeight: 800, color: 'var(--text-primary)', wordBreak: 'break-word' }}>
              {sumFormula} = {fmtNum(bh.totalBuchholz)}
            </span>
          </div>

          {showCut1Step && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.bhCut1CalcLabel}:</span>
              <span className="sp-tabular" style={{ fontWeight: 800, color: 'var(--text-primary)' }}>
                {fmtNum(bh.totalBuchholz)} − {fmtNum(bh.droppedContribution)}
                {bh.droppedRoundNumber ? ` (R${bh.droppedRoundNumber})` : ''} = {fmtNum(bh.buchholzCut1)}
              </span>
            </div>
          )}

          {bh.primaryBuchholzCriterion === 'median_buchholz' && bh.medianBuchholz !== undefined && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.bhMedianCalcLabel}:</span>
              <span className="sp-tabular" style={{ fontWeight: 800, color: 'var(--text-primary)' }}>
                {fmtNum(bh.medianBuchholz)}
              </span>
            </div>
          )}

          <div
            data-testid="buchholz-standings-final"
            style={{
              marginTop: '1px',
              paddingTop: '3px',
              borderTop: '1px solid var(--border-light)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '6px',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontWeight: 800, color: accentHex }}>{sp.bhFinalStandingsScore}:</span>
            <span className="sp-tabular" style={{ fontSize: '13px', fontWeight: 900, color: accentHex }}>
              {fmtNum(bh.finalBuchholzUsed)}
            </span>
          </div>
        </div>
      )}

      {/* Compact Equal-Points Ranking Comparison */}
      {bh.equalPointPeers.length > 1 && (
        <div
          data-testid="buchholz-equal-points-peers"
          style={{
            padding: '6px 9px',
            borderRadius: '8px',
            border: '1px solid var(--border-light)',
            backgroundColor: 'var(--bg-surface)',
            display: 'flex',
            flexDirection: 'column',
            gap: '3px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '6px', flexWrap: 'wrap', lineHeight: 1.25 }}>
            <span style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>
              {sp.bhEqualPointsTitle} ({formatCriterionValue(bh.subjectPoints, 'points')} {sp.points})
            </span>
            <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>{sp.bhEqualPointsHint}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {bh.equalPointPeers.map((peer) => {
              const isSubject =
                bh.scope === 'individual'
                  ? peer.code === player.playerCode
                  : peer.name === bh.subjectName
              const clickable = bh.scope === 'individual' && !isSubject
              return (
                <div
                  key={`${peer.code}-${peer.name}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '6px',
                    padding: '3px 6px',
                    borderRadius: '6px',
                    backgroundColor: isSubject ? `${accentHex}12` : 'var(--bg-elevated)',
                    border: `1px solid ${isSubject ? `${accentHex}55` : 'var(--border-light)'}`,
                    fontSize: '11px',
                    lineHeight: 1.25,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flexWrap: 'wrap' }}>
                    <span className="sp-tabular" style={{ fontWeight: 800, color: isSubject ? accentHex : 'var(--text-secondary)', flexShrink: 0 }}>
                      #{peer.rankLabel}
                    </span>
                    {clickable ? (
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(peer.code)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          font: 'inherit',
                          fontWeight: 700,
                          color: 'var(--text-primary)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          wordBreak: 'break-word',
                        }}
                      >
                        {peer.name}
                      </button>
                    ) : (
                      <span
                        style={{
                          fontWeight: isSubject ? 800 : 600,
                          color: 'var(--text-primary)',
                          wordBreak: 'break-word',
                        }}
                      >
                        {peer.name}
                      </span>
                    )}
                  </div>
                  <span className="sp-tabular" style={{ fontWeight: 800, color: isSubject ? accentHex : 'var(--text-primary)', flexShrink: 0, whiteSpace: 'nowrap' }}>
                    {primaryLabel}: {fmtNum(peer.finalBuchholzUsed)}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
