import React, { useState } from 'react'
import { BarChart3, TrendingUp } from 'lucide-react'
import type { PublicPlayerProfile } from '../../lib/spectatorDisplay'
import { formatCriterionValue, type SpectatorTranslations } from './spectatorHelpers'

interface PlayerChartsProps {
  player: PublicPlayerProfile
  totalPlayers: number
  accentHex: string
  sp: SpectatorTranslations
}

/**
 * Responsive SVG performance visualizations:
 * 1. Score progression across rounds
 * 2. Rank movement across rounds (when >= 1 resolved round exists)
 * 3. Win / Draw / Loss visual distribution bar
 */
export const PlayerCharts: React.FC<PlayerChartsProps> = ({ player, totalPlayers, accentHex, sp }) => {
  const [activeScoreIdx, setActiveScoreIdx] = useState<number | null>(null)
  const [activeRankIdx, setActiveRankIdx] = useState<number | null>(null)

  const prog = player.roundProgression || []
  const totalWdl = player.wins + player.draws + player.losses
  const winW = totalWdl > 0 ? (player.wins / totalWdl) * 100 : 0
  const drawW = totalWdl > 0 ? (player.draws / totalWdl) * 100 : 0
  const lossW = totalWdl > 0 ? Math.max(0, 100 - winW - drawW) : 0

  const chartWidth = Math.max(290, prog.length * 46)
  const chartHeight = 148
  const padX = 28
  const padY = 20
  const innerW = chartWidth - padX * 2
  const innerH = chartHeight - padY * 2

  const maxPts = Math.max(1, ...prog.map((p) => p.cumulativePoints), player.points)
  const xFor = (idx: number) =>
    prog.length <= 1 ? padX + innerW / 2 : padX + (idx / (prog.length - 1)) * innerW
  const yScoreFor = (pts: number) => padY + innerH - (pts / maxPts) * innerH

  const maxRank = Math.max(2, totalPlayers, ...prog.map((p) => p.rank))
  const yRankFor = (rk: number) =>
    padY + ((Math.max(1, rk) - 1) / Math.max(1, maxRank - 1)) * innerH

  const scorePointsStr = prog.map((p, i) => `${xFor(i).toFixed(1)},${yScoreFor(p.cumulativePoints).toFixed(1)}`).join(' ')
  const scoreAreaPath =
    prog.length > 1
      ? `M ${xFor(0).toFixed(1)},${(padY + innerH).toFixed(1)} ` +
        prog.map((p, i) => `L ${xFor(i).toFixed(1)},${yScoreFor(p.cumulativePoints).toFixed(1)}`).join(' ') +
        ` L ${xFor(prog.length - 1).toFixed(1)},${(padY + innerH).toFixed(1)} Z`
      : ''
  const rankPointsStr = prog.map((p, i) => `${xFor(i).toFixed(1)},${yRankFor(p.rank).toFixed(1)}`).join(' ')

  const bestRank = prog.length > 0 ? Math.min(...prog.map((p) => p.rank)) : null
  const firstRank = prog.length > 0 ? prog[0].rank : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }} data-testid="spectator-charts-section">
      {/* W / D / L Stacked Distribution Bar */}
      <div className="sp-card" style={{ padding: '12px 14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
          <span style={{ fontSize: '13px', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <BarChart3 size={14} style={{ color: accentHex }} />
            {sp.wdlDistribution}
          </span>
          <span className="sp-tabular" style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 700 }}>
            {player.wins}W · {player.draws}D · {player.losses}L
          </span>
        </div>

        {totalWdl === 0 ? (
          <div style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}>{sp.notEnoughRoundsChart}</div>
        ) : (
          <>
            <div
              style={{
                height: '12px',
                borderRadius: '999px',
                overflow: 'hidden',
                display: 'flex',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-light)',
              }}
              aria-label={`${player.wins} wins, ${player.draws} draws, ${player.losses} losses`}
            >
              {winW > 0 && <div style={{ width: `${winW}%`, backgroundColor: '#16a34a', transition: 'width 300ms ease' }} />}
              {drawW > 0 && <div style={{ width: `${drawW}%`, backgroundColor: '#64748b', transition: 'width 300ms ease' }} />}
              {lossW > 0 && <div style={{ width: `${lossW}%`, backgroundColor: '#ef4444', transition: 'width 300ms ease' }} />}
            </div>
            <div style={{ display: 'flex', gap: '14px', marginTop: '8px', flexWrap: 'wrap', fontSize: '11px', color: 'var(--text-secondary)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#16a34a' }} />
                {sp.winsLabel}: <strong className="sp-tabular">{player.wins}</strong>
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#64748b' }} />
                {sp.drawsLabel}: <strong className="sp-tabular">{player.draws}</strong>
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#ef4444' }} />
                {sp.lossesLabel}: <strong className="sp-tabular">{player.losses}</strong>
              </span>
            </div>
          </>
        )}
      </div>

      {/* Score Progression & Rank Movement Side-by-Side / Stacked */}
      <div className="sp-charts-grid">
        {/* Score Progression */}
        <div className="sp-card" style={{ padding: '12px 14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '6px' }}>
            <span style={{ fontSize: '13px', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <TrendingUp size={14} style={{ color: accentHex }} />
              {sp.scoreProgression}
            </span>
            {activeScoreIdx !== null && prog[activeScoreIdx] && (
              <span className="sp-tabular" style={{ fontSize: '11px', fontWeight: 700, color: accentHex }}>
                R{prog[activeScoreIdx].roundNumber}: {formatCriterionValue(prog[activeScoreIdx].cumulativePoints)} {sp.earned}
              </span>
            )}
          </div>

          {prog.length === 0 ? (
            <div style={{ padding: '24px 6px', textAlign: 'center', fontSize: '12px', color: 'var(--text-tertiary)' }}>
              {sp.notEnoughRoundsChart}
            </div>
          ) : (
            <div className="sp-chart-scroll">
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                style={{ width: '100%', minWidth: prog.length > 6 ? `${chartWidth}px` : undefined, height: 'auto', display: 'block' }}
                role="img"
                aria-label={sp.scoreProgression}
              >
                {/* Horizontal grid lines */}
                {[0, 0.5, 1].map((frac) => {
                  const val = maxPts * frac
                  const y = yScoreFor(val)
                  return (
                    <g key={frac}>
                      <line x1={padX} y1={y} x2={chartWidth - padX} y2={y} stroke="var(--border-color)" strokeDasharray="3 3" />
                      <text x={4} y={y + 3} fontSize="10" fill="var(--text-tertiary)">
                        {formatCriterionValue(val)}
                      </text>
                    </g>
                  )
                })}

                {scoreAreaPath && <path d={scoreAreaPath} fill={accentHex} fillOpacity={0.12} />}
                {prog.length > 1 && (
                  <polyline
                    fill="none"
                    stroke={accentHex}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={scorePointsStr}
                  />
                )}

                {prog.map((pt, i) => {
                  const cx = xFor(i)
                  const cy = yScoreFor(pt.cumulativePoints)
                  const isActive = activeScoreIdx === i
                  return (
                    <g
                      key={pt.roundNumber}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setActiveScoreIdx(isActive ? null : i)}
                    >
                      <circle cx={cx} cy={cy} r={isActive ? 6 : 4.5} fill={accentHex} stroke="var(--bg-surface)" strokeWidth="2" />
                      <text x={cx} y={chartHeight - 4} textAnchor="middle" fontSize="10" fill="var(--text-tertiary)">
                        R{pt.roundNumber}
                      </text>
                      <text x={cx} y={Math.max(11, cy - 8)} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text-primary)">
                        {formatCriterionValue(pt.cumulativePoints)}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>
          )}
        </div>

        {/* Rank Movement */}
        <div className="sp-card" style={{ padding: '12px 14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '6px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '13px', fontWeight: 800 }}>
              {sp.rankMovement}
            </span>
            {activeRankIdx !== null && prog[activeRankIdx] ? (
              <span className="sp-tabular" style={{ fontSize: '11px', fontWeight: 700, color: '#16a34a' }}>
                R{prog[activeRankIdx].roundNumber}: #{prog[activeRankIdx].rankLabel}
              </span>
            ) : firstRank !== null && bestRank !== null ? (
              <span className="sp-tabular" style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>
                {sp.startedRank} #{firstRank} → {sp.peakRank} #{bestRank} → #{player.rank}
              </span>
            ) : null}
          </div>

          {prog.length === 0 ? (
            <div style={{ padding: '24px 6px', textAlign: 'center', fontSize: '12px', color: 'var(--text-tertiary)' }}>
              {sp.notEnoughRoundsChart}
            </div>
          ) : (
            <div className="sp-chart-scroll">
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                style={{ width: '100%', minWidth: prog.length > 6 ? `${chartWidth}px` : undefined, height: 'auto', display: 'block' }}
                role="img"
                aria-label={sp.rankMovement}
              >
                {[1, Math.ceil(maxRank / 2), maxRank]
                  .filter((v, i, arr) => arr.indexOf(v) === i)
                  .map((rk) => {
                    const y = yRankFor(rk)
                    return (
                      <g key={rk}>
                        <line x1={padX} y1={y} x2={chartWidth - padX} y2={y} stroke="var(--border-color)" strokeDasharray="3 3" />
                        <text x={4} y={y + 3} fontSize="10" fill="var(--text-tertiary)">
                          #{rk}
                        </text>
                      </g>
                    )
                  })}

                {prog.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#16a34a"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={rankPointsStr}
                  />
                )}

                {prog.map((pt, i) => {
                  const cx = xFor(i)
                  const cy = yRankFor(pt.rank)
                  const isActive = activeRankIdx === i
                  return (
                    <g
                      key={pt.roundNumber}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setActiveRankIdx(isActive ? null : i)}
                    >
                      <circle cx={cx} cy={cy} r={isActive ? 6 : 4.5} fill="#16a34a" stroke="var(--bg-surface)" strokeWidth="2" />
                      <text x={cx} y={chartHeight - 4} textAnchor="middle" fontSize="10" fill="var(--text-tertiary)">
                        R{pt.roundNumber}
                      </text>
                      <text x={cx} y={Math.max(11, cy - 8)} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text-primary)">
                        #{pt.rank}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
