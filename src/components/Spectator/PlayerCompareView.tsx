import React, { useMemo, useState } from 'react'
import { ArrowLeftRight, Swords } from 'lucide-react'
import type { PublicPlayerProfile, PublicRankingCriterionId } from '../../lib/spectatorDisplay'
import { formatCriterionValue, getCriterionLabel, getRoundVisualMeta, type SpectatorTranslations } from './spectatorHelpers'

interface PlayerCompareViewProps {
  primaryPlayer: PublicPlayerProfile
  allPlayers: PublicPlayerProfile[]
  rankingCriteria: PublicRankingCriterionId[]
  accentHex: string
  sp: SpectatorTranslations
  onSelectPrimary: (playerCode: string) => void
}

/**
 * Mobile-friendly side-by-side comparison of two players:
 * Points, Rank, Record, Tiebreaks, Direct Head-to-Head game (if played), and dual Score Progression chart.
 */
export const PlayerCompareView: React.FC<PlayerCompareViewProps> = ({
  primaryPlayer,
  allPlayers,
  rankingCriteria,
  accentHex,
  sp,
  onSelectPrimary,
}) => {
  const candidates = useMemo(
    () => allPlayers.filter((p) => p.playerCode !== primaryPlayer.playerCode),
    [allPlayers, primaryPlayer.playerCode]
  )

  const defaultOtherCode = useMemo(() => {
    const neighbor =
      primaryPlayer.positionExplanation?.above?.targetCode ||
      primaryPlayer.positionExplanation?.below?.targetCode ||
      candidates[0]?.playerCode ||
      ''
    return neighbor
  }, [primaryPlayer, candidates])

  const [otherCode, setOtherCode] = useState<string>(defaultOtherCode)

  const secondaryPlayer = useMemo(() => {
    const explicit = candidates.find((p) => p.playerCode === otherCode)
    return explicit || candidates[0] || null
  }, [candidates, otherCode])

  const headToHeadGames = useMemo(() => {
    if (!secondaryPlayer) return []
    return primaryPlayer.roundsHistory.filter((h) => h.opponentCode === secondaryPlayer.playerCode)
  }, [primaryPlayer, secondaryPlayer])

  if (!secondaryPlayer) {
    return (
      <section className="sp-card" data-testid="spectator-compare-view">
        <div style={{ fontSize: '13px', color: 'var(--text-secondary)', textAlign: 'center', padding: '20px 8px' }}>
          {sp.noStandingsYet}
        </div>
      </section>
    )
  }

  const tiebreakIds = rankingCriteria.filter((c) => c !== 'points').slice(0, 3)

  // Overlaid SVG progression calculation
  const progA = primaryPlayer.roundProgression || []
  const progB = secondaryPlayer.roundProgression || []
  const roundsCount = Math.max(progA.length, progB.length)
  const maxPts = Math.max(1, ...progA.map((p) => p.cumulativePoints), ...progB.map((p) => p.cumulativePoints))
  const w = Math.max(290, roundsCount * 46)
  const h = 148
  const padX = 28
  const padY = 20
  const iw = w - padX * 2
  const ih = h - padY * 2
  const xAt = (idx: number) => (roundsCount <= 1 ? padX + iw / 2 : padX + (idx / (roundsCount - 1)) * iw)
  const yAt = (pts: number) => padY + ih - (pts / maxPts) * ih

  const lineA = progA.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.cumulativePoints).toFixed(1)}`).join(' ')
  const lineB = progB.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.cumulativePoints).toFixed(1)}`).join(' ')

  return (
    <section className="sp-card" data-testid="spectator-compare-view" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <h2 className="sp-section-title">
          <ArrowLeftRight size={16} style={{ color: accentHex }} />
          {sp.compareTitle}
        </h2>
      </div>

      {/* Opponent Selector */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <label htmlFor="compare-player-select" style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)' }}>
          {sp.selectOpponentCompare}
        </label>
        <select
          id="compare-player-select"
          value={secondaryPlayer.playerCode}
          onChange={(e) => setOtherCode(e.target.value)}
          data-testid="compare-player-select"
          className="form-input"
          style={{ width: '100%', minHeight: '44px' }}
        >
          {candidates.map((c) => (
            <option key={c.playerCode} value={c.playerCode}>
              #{c.rankLabel} {c.fullName} ({formatCriterionValue(c.points, 'points')} {sp.earned})
            </option>
          ))}
        </select>
      </div>

      {/* Player Headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '8px' }}>
        <div
          style={{
            padding: '10px',
            borderRadius: '10px',
            border: `1.5px solid ${accentHex}`,
            backgroundColor: 'var(--brand-violet-subtle)',
            minWidth: 0,
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 800, color: accentHex }}>#{primaryPlayer.rankLabel}</div>
          <div style={{ fontWeight: 800, fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {primaryPlayer.fullName}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onSelectPrimary(secondaryPlayer.playerCode)}
          style={{
            padding: '10px',
            borderRadius: '10px',
            border: '1.5px solid #16a34a',
            backgroundColor: 'var(--success-light)',
            color: 'var(--text-primary)',
            textAlign: 'left',
            cursor: 'pointer',
            minWidth: 0,
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#16a34a' }}>#{secondaryPlayer.rankLabel}</div>
          <div style={{ fontWeight: 800, fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {secondaryPlayer.fullName}
          </div>
        </button>
      </div>

      {/* Head-to-Head Encounter */}
      <div
        data-testid="compare-head-to-head"
        style={{
          padding: '10px 12px',
          borderRadius: '10px',
          backgroundColor: 'var(--bg-elevated)',
          border: '1px solid var(--border-light)',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
        }}
      >
        <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-tertiary)', display: 'flex', alignItems: 'center', gap: '5px' }}>
          <Swords size={12} style={{ color: accentHex }} />
          {sp.headToHead}
        </div>
        {headToHeadGames.length === 0 ? (
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{sp.noDirectGame}</div>
        ) : (
          headToHeadGames.map((g) => {
            const vis = getRoundVisualMeta(g, sp)
            return (
              <div key={g.roundNumber} className="sp-tabular" style={{ fontSize: '13px', fontWeight: 700, display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <span>R{g.roundNumber}:</span>
                <span style={{ color: vis.fg }}>{vis.label}</span>
                <span>({g.result || sp.pendingTag}, {g.color === 'W' ? sp.whitePiece : sp.blackPiece})</span>
              </div>
            )
          })
        )}
      </div>

      {/* Stat Comparison Table */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {[
          {
            label: sp.points,
            valA: formatCriterionValue(primaryPlayer.points, 'points'),
            valB: formatCriterionValue(secondaryPlayer.points, 'points'),
          },
          {
            label: sp.record,
            valA: `${primaryPlayer.wins}-${primaryPlayer.draws}-${primaryPlayer.losses}`,
            valB: `${secondaryPlayer.wins}-${secondaryPlayer.draws}-${secondaryPlayer.losses}`,
          },
          {
            label: sp.winPctLabel,
            valA: `${primaryPlayer.winPct}%`,
            valB: `${secondaryPlayer.winPct}%`,
          },
          {
            label: sp.performance,
            valA: `${primaryPlayer.performancePct}%`,
            valB: `${secondaryPlayer.performancePct}%`,
          },
          ...tiebreakIds.map((critId) => {
            const eA = primaryPlayer.positionExplanation?.criteriaValues.find((c) => c.criterion === critId)
            const eB = secondaryPlayer.positionExplanation?.criteriaValues.find((c) => c.criterion === critId)
            return {
              label: getCriterionLabel(critId, sp),
              valA: eA?.available ? formatCriterionValue(eA.value, critId) : '—',
              valB: eB?.available ? formatCriterionValue(eB.value, critId) : '—',
            }
          }),
        ].map((row) => (
          <div
            key={row.label}
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 10px',
              borderRadius: '9px',
              backgroundColor: 'var(--bg-elevated)',
              fontSize: '13px',
            }}
          >
            <div className="sp-tabular" style={{ fontWeight: 800, color: accentHex }}>{row.valA}</div>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600, textAlign: 'center' }}>{row.label}</div>
            <div className="sp-tabular" style={{ fontWeight: 800, color: '#16a34a', textAlign: 'right' }}>{row.valB}</div>
          </div>
        ))}
      </div>

      {/* Dual Score Progression Chart */}
      {roundsCount > 0 && (
        <div style={{ paddingTop: '4px' }}>
          <div style={{ fontSize: '12px', fontWeight: 800, marginBottom: '6px' }}>{sp.compareProgressChart}</div>
          <div className="sp-chart-scroll">
            <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', minWidth: roundsCount > 6 ? `${w}px` : undefined, height: 'auto', display: 'block' }}>
              {[0, 0.5, 1].map((f) => {
                const v = maxPts * f
                const y = yAt(v)
                return (
                  <g key={f}>
                    <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="var(--border-color)" strokeDasharray="3 3" />
                    <text x={4} y={y + 3} fontSize="10" fill="var(--text-tertiary)">{formatCriterionValue(v)}</text>
                  </g>
                )
              })}
              {progA.length > 1 && <polyline fill="none" stroke={accentHex} strokeWidth="2.5" strokeLinecap="round" points={lineA} />}
              {progB.length > 1 && <polyline fill="none" stroke="#16a34a" strokeWidth="2.5" strokeDasharray="5 3" strokeLinecap="round" points={lineB} />}
              {progA.map((p, i) => (
                <g key={`a-${p.roundNumber}`}>
                  <circle cx={xAt(i)} cy={yAt(p.cumulativePoints)} r="4" fill={accentHex} />
                  <text x={xAt(i)} y={h - 4} textAnchor="middle" fontSize="10" fill="var(--text-tertiary)">R{p.roundNumber}</text>
                </g>
              ))}
              {progB.map((p, i) => (
                <circle key={`b-${p.roundNumber}`} cx={xAt(i)} cy={yAt(p.cumulativePoints)} r="3.5" fill="#16a34a" />
              ))}
            </svg>
          </div>
        </div>
      )}
    </section>
  )
}
