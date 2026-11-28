import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, Swords } from 'lucide-react'
import type { PublicPlayerProfile, PublicRankingCriterionId } from '../../lib/spectatorDisplay'
import { formatCriterionValue, getCriterionLabel, getRoundVisualMeta, type SpectatorTranslations } from './spectatorHelpers'

interface PlayerCompareViewProps {
  primaryPlayer?: PublicPlayerProfile | null
  allPlayers: PublicPlayerProfile[]
  rankingCriteria: PublicRankingCriterionId[]
  accentHex: string
  sp: SpectatorTranslations
  onSelectPrimary: (playerCode: string) => void
}

function resolveInitialPlayer1Code(
  initialPrimary: PublicPlayerProfile | null | undefined,
  allPlayers: PublicPlayerProfile[]
): string {
  if (initialPrimary && allPlayers.some((p) => p.playerCode === initialPrimary.playerCode)) {
    return initialPrimary.playerCode
  }
  return allPlayers[0]?.playerCode || ''
}

function resolveDefaultPlayer2Code(
  player1: PublicPlayerProfile | null,
  allPlayers: PublicPlayerProfile[]
): string {
  if (!player1) return allPlayers[1]?.playerCode || ''
  const candidates = allPlayers.filter((p) => p.playerCode !== player1.playerCode)
  const neighbor =
    player1.positionExplanation?.above?.targetCode ||
    player1.positionExplanation?.below?.targetCode
  if (neighbor && candidates.some((c) => c.playerCode === neighbor)) {
    return neighbor
  }
  return candidates[0]?.playerCode || ''
}

function formatCompareOptionLabel(p: PublicPlayerProfile, earnedLabel: string): string {
  return `#${p.rankLabel} ${p.fullName} (${formatCriterionValue(p.points, 'points')} ${earnedLabel})`
}

/**
 * Mobile-friendly side-by-side comparison of any two players:
 * Points, Rank, Record, Tiebreaks, Direct Head-to-Head game (if played), and dual Score Progression chart.
 */
export const PlayerCompareView: React.FC<PlayerCompareViewProps> = ({
  primaryPlayer: initialPrimaryPlayer,
  allPlayers,
  rankingCriteria,
  accentHex,
  sp,
  onSelectPrimary,
}) => {
  const [player1Code, setPlayer1Code] = useState<string>(() =>
    resolveInitialPlayer1Code(initialPrimaryPlayer, allPlayers)
  )
  const [player2Code, setPlayer2Code] = useState<string>(() => {
    const p1Code = resolveInitialPlayer1Code(initialPrimaryPlayer, allPlayers)
    const p1 = allPlayers.find((p) => p.playerCode === p1Code) || allPlayers[0] || null
    return resolveDefaultPlayer2Code(p1, allPlayers)
  })

  const prevPropPrimaryCodeRef = useRef<string | null>(initialPrimaryPlayer?.playerCode ?? null)
  useEffect(() => {
    const nextPropCode = initialPrimaryPlayer?.playerCode ?? null
    if (!nextPropCode || nextPropCode === prevPropPrimaryCodeRef.current) return
    prevPropPrimaryCodeRef.current = nextPropCode
    setPlayer1Code(nextPropCode)
    setPlayer2Code((prevP2) => {
      if (prevP2 && prevP2 !== nextPropCode && allPlayers.some((p) => p.playerCode === prevP2)) {
        return prevP2
      }
      const nextP1 = allPlayers.find((p) => p.playerCode === nextPropCode) || null
      return resolveDefaultPlayer2Code(nextP1, allPlayers)
    })
  }, [initialPrimaryPlayer?.playerCode, allPlayers])

  const primaryPlayer = useMemo(() => {
    return (
      allPlayers.find((p) => p.playerCode === player1Code) ||
      initialPrimaryPlayer ||
      allPlayers[0] ||
      null
    )
  }, [allPlayers, player1Code, initialPrimaryPlayer])

  const secondaryPlayer = useMemo(() => {
    if (!primaryPlayer) return null
    const explicit = allPlayers.find(
      (p) => p.playerCode === player2Code && p.playerCode !== primaryPlayer.playerCode
    )
    if (explicit) return explicit
    const fallbackCode = resolveDefaultPlayer2Code(primaryPlayer, allPlayers)
    return allPlayers.find((p) => p.playerCode === fallbackCode) || null
  }, [allPlayers, player2Code, primaryPlayer])

  const headToHeadGames = useMemo(() => {
    if (!primaryPlayer || !secondaryPlayer) return []
    return primaryPlayer.roundsHistory.filter((h) => h.opponentCode === secondaryPlayer.playerCode)
  }, [primaryPlayer, secondaryPlayer])

  const handleSelectPlayer1 = (nextCode: string) => {
    if (!nextCode || nextCode === secondaryPlayer?.playerCode) return
    setPlayer1Code(nextCode)
  }

  const handleSelectPlayer2 = (nextCode: string) => {
    if (!nextCode || nextCode === primaryPlayer?.playerCode) return
    setPlayer2Code(nextCode)
  }

  if (!primaryPlayer || !secondaryPlayer) {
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

      {/* Independent Player 1 & Player 2 Selectors */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', minWidth: 0 }}>
          <label htmlFor="compare-player1-select" style={{ fontSize: '12px', fontWeight: 700, color: accentHex }}>
            {sp.selectPlayer1Compare}
          </label>
          <select
            id="compare-player1-select"
            value={primaryPlayer.playerCode}
            onChange={(e) => handleSelectPlayer1(e.target.value)}
            data-testid="compare-player1-select"
            className="form-input"
            style={{ width: '100%', minHeight: '44px' }}
          >
            {allPlayers.map((c) => (
              <option key={c.playerCode} value={c.playerCode} disabled={c.playerCode === secondaryPlayer.playerCode}>
                {formatCompareOptionLabel(c, sp.earned)}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', minWidth: 0 }}>
          <label htmlFor="compare-player2-select" style={{ fontSize: '12px', fontWeight: 700, color: '#16a34a' }}>
            {sp.selectPlayer2Compare}
          </label>
          <select
            id="compare-player2-select"
            value={secondaryPlayer.playerCode}
            onChange={(e) => handleSelectPlayer2(e.target.value)}
            data-testid="compare-player2-select"
            className="form-input"
            style={{ width: '100%', minHeight: '44px' }}
          >
            {allPlayers.map((c) => (
              <option key={c.playerCode} value={c.playerCode} disabled={c.playerCode === primaryPlayer.playerCode}>
                {formatCompareOptionLabel(c, sp.earned)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Player Headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '8px' }}>
        <button
          type="button"
          onClick={() => onSelectPrimary(primaryPlayer.playerCode)}
          data-testid="compare-card-player1"
          style={{
            padding: '10px',
            borderRadius: '10px',
            border: `1.5px solid ${accentHex}`,
            backgroundColor: 'var(--brand-violet-subtle)',
            color: 'var(--text-primary)',
            textAlign: 'left',
            cursor: 'pointer',
            minWidth: 0,
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 800, color: accentHex }}>#{primaryPlayer.rankLabel}</div>
          <div style={{ fontWeight: 800, fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {primaryPlayer.fullName}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onSelectPrimary(secondaryPlayer.playerCode)}
          data-testid="compare-card-player2"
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
