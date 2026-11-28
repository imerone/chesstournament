import { useState } from 'react'
import { Lock, Unlock, ChevronDown, ChevronUp, CheckCircle, Clock } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import type { Match, Team, Player, GameResult } from '../../../../types'
import { getBlackPoints, getWhitePoints, isResolvedResult } from '../../../../lib/standings'

interface MatchCardProps {
    match: Match
    matchIndex: number
    teams: Team[]
    players: Player[]
    isLocked: boolean
    onResultChange: (gameId: string, result: GameResult, currentResult: GameResult | null) => void
    compact?: boolean
    roundId?: string
    onLockRound?: (roundId: string) => void
    onUnlockRound?: (roundId: string) => void
    blackHandicapEnabled?: boolean
    blackHandicapValue?: number
    defaultExpanded?: boolean
}

export default function MatchCard({
    match, teams, players, isLocked,
    onResultChange, roundId = '', onLockRound, onUnlockRound,
    blackHandicapEnabled, blackHandicapValue = 0.1,
    defaultExpanded = false,
}: MatchCardProps) {
    const [expanded, setExpanded] = useState(defaultExpanded)

    const homeTeam = teams.find(t => t.id === match.homeTeamId)
    const awayTeam = match.awayTeamId ? teams.find(t => t.id === match.awayTeamId) : null

    // ── Pending TBD ────────────────────────────────────────────────────────────
    if (match.homeTeamId === '_pending') {
        return (
            <div style={{
                padding: '12px 14px', borderRadius: '10px',
                border: '1px dashed rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.02)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
                <span style={{ color: 'var(--c-text3)', fontSize: '12px', fontStyle: 'italic' }}>TBD vs TBD</span>
            </div>
        )
    }
    if (!homeTeam) return null

    // ── BYE ────────────────────────────────────────────────────────────────────
    if (!awayTeam || match.awayTeamId === '_pending') {
        const isTBD = match.awayTeamId === '_pending'
        return (
            <div style={{
                padding: '10px 14px', borderRadius: '10px',
                border: `1px dashed ${isTBD ? 'rgba(255,255,255,0.08)' : 'rgba(16,185,129,0.2)'}`,
                background: isTBD ? 'rgba(255,255,255,0.02)' : 'rgba(16,185,129,0.04)',
                display: 'flex', alignItems: 'center', gap: '10px',
                opacity: isTBD ? 0.4 : 0.8,
            }}>
                <span style={{ fontFamily: 'var(--font-head)', fontSize: '13px', fontWeight: '700', color: 'var(--c-text1)' }}>
                    {homeTeam.name}
                </span>
                <span style={{
                    marginLeft: 'auto', padding: '2px 10px', borderRadius: '6px',
                    fontSize: '10px', fontWeight: '700',
                    background: isTBD ? 'rgba(255,255,255,0.06)' : 'rgba(16,185,129,0.15)',
                    color: isTBD ? 'var(--c-text3)' : 'var(--c-green)',
                }}>
                    {isTBD ? 'TBD' : 'BYE'}
                </span>
            </div>
        )
    }

    // ── Score ──────────────────────────────────────────────────────────────────
    let homeScore = 0, awayScore = 0
    match.games.forEach(game => {
        if (!isResolvedResult(game.result)) return
        const wp = players.find(p => p.id === game.whitePlayerId)
        const bp = players.find(p => p.id === game.blackPlayerId)
        const isHomeWhite = wp ? wp.teamId === match.homeTeamId : bp ? bp.teamId !== match.homeTeamId : game.deskNumber % 2 === 1
        const wPts = getWhitePoints(game.result)
        const bPts = getBlackPoints(game.result)
        if (isHomeWhite) {
            homeScore += wPts
            awayScore += bPts
        } else {
            homeScore += bPts
            awayScore += wPts
        }
    })

    const totalGames = match.games.length
    const completedGames = match.games.filter(g => isResolvedResult(g.result)).length
    const allDone = totalGames > 0 && completedGames === totalGames
    const hasStarted = completedGames > 0
    const homeWins = allDone && homeScore > awayScore
    const awayWins = allDone && awayScore > homeScore
    const fmt = (n: number) => n % 1 === 0 ? String(n) : n.toFixed(1)

    return (
        <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            style={{
                background: 'var(--c-surface)',
                border: `1px solid ${allDone ? 'rgba(37,99,235,0.2)' : 'var(--c-border)'}`,
                borderRadius: '12px',
                overflow: 'hidden',
                transition: 'border-color 0.2s',
            }}
        >
            {/* ── Match Header ────────────────────────────────────────────────────── */}
            <div
                onClick={() => setExpanded(e => !e)}
                style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr auto 1fr',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '12px 14px',
                    cursor: 'pointer',
                    background: allDone ? 'rgba(37,99,235,0.04)' : 'transparent',
                    userSelect: 'none',
                }}
            >
                {/* Home team */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{
                        width: '30px', height: '30px', borderRadius: '7px', flexShrink: 0,
                        background: homeWins ? 'rgba(245,158,11,0.18)' : 'rgba(37,99,235,0.12)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontFamily: 'var(--font-head)', fontSize: '10px', fontWeight: '800',
                        color: homeWins ? 'var(--c-gold)' : '#2563eb',
                    }}>
                        {homeTeam.code.slice(0, 3)}
                    </div>
                    <div>
                        <div style={{
                            fontSize: '13px', fontWeight: homeWins ? '800' : '600',
                            color: homeWins ? 'var(--c-gold)' : 'var(--c-text1)',
                            fontFamily: homeWins ? 'var(--font-head)' : 'inherit',
                            textDecoration: allDone && awayWins ? 'line-through' : 'none',
                            opacity: allDone && awayWins ? 0.4 : 1,
                        }}>
                            {homeWins && '🏆 '}{homeTeam.name}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--c-text3)' }}>Home · ♔</div>
                    </div>
                </div>

                {/* Score */}
                <div style={{ textAlign: 'center' }}>
                    <div style={{
                        fontFamily: 'var(--font-mono)', fontSize: '22px', fontWeight: '800',
                        color: 'var(--c-text1)', display: 'flex', alignItems: 'center', gap: '8px',
                        opacity: !hasStarted ? 0.25 : 1,
                    }}>
                        <span style={{ color: homeWins ? 'var(--c-gold)' : 'var(--c-text1)' }}>{fmt(homeScore)}</span>
                        <span style={{ color: 'var(--c-text3)', fontSize: '16px', fontWeight: '400' }}>—</span>
                        <span style={{ color: awayWins ? 'var(--c-gold)' : 'var(--c-text1)' }}>{fmt(awayScore)}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', marginTop: '2px' }}>
                        {allDone ? (
                            <span style={{
                                fontSize: '10px', fontWeight: '700', padding: '1px 7px', borderRadius: '20px',
                                background: 'rgba(16,185,129,0.12)', color: 'var(--c-green)',
                                display: 'flex', alignItems: 'center', gap: '3px',
                            }}>
                                <CheckCircle size={9} /> DONE
                            </span>
                        ) : hasStarted ? (
                            <span style={{
                                fontSize: '10px', fontWeight: '700', padding: '1px 7px', borderRadius: '20px',
                                background: 'rgba(239,68,68,0.12)', color: 'var(--c-red)',
                                display: 'flex', alignItems: 'center', gap: '3px',
                            }}>
                                <span style={{
                                    width: '5px', height: '5px', borderRadius: '50%',
                                    background: 'var(--c-red)', display: 'inline-block',
                                    animation: 'pulse-dot 1.2s ease-in-out infinite',
                                }} /> LIVE
                            </span>
                        ) : (
                            <span style={{
                                fontSize: '10px', color: 'var(--c-text3)',
                                display: 'flex', alignItems: 'center', gap: '3px',
                            }}>
                                <Clock size={9} /> {completedGames}/{totalGames}
                            </span>
                        )}
                    </div>
                </div>

                {/* Away team */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
                    <div style={{ textAlign: 'right' }}>
                        <div style={{
                            fontSize: '13px', fontWeight: awayWins ? '800' : '600',
                            color: awayWins ? 'var(--c-gold)' : 'var(--c-text1)',
                            fontFamily: awayWins ? 'var(--font-head)' : 'inherit',
                            textDecoration: allDone && homeWins ? 'line-through' : 'none',
                            opacity: allDone && homeWins ? 0.4 : 1,
                        }}>
                            {awayWins && '🏆 '}{awayTeam.name}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--c-text3)', textAlign: 'right' }}>Away · ♚</div>
                    </div>
                    <div style={{
                        width: '30px', height: '30px', borderRadius: '7px', flexShrink: 0,
                        background: awayWins ? 'rgba(245,158,11,0.18)' : 'rgba(239,68,68,0.1)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontFamily: 'var(--font-head)', fontSize: '10px', fontWeight: '800',
                        color: awayWins ? 'var(--c-gold)' : 'var(--c-red)',
                    }}>
                        {awayTeam.code.slice(0, 3)}
                    </div>
                </div>
            </div>

            {/* ── Board results (expandable) ──────────────────────────────────────── */}
            <AnimatePresence initial={false}>
                {expanded && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.18 }}
                        style={{ overflow: 'hidden' }}
                    >
                        <div style={{ borderTop: '1px solid var(--c-border)', padding: '8px 12px' }}>
                            {match.games.map((game, gi) => {
                                const whitePlayer = players.find(p => p.id === game.whitePlayerId)
                                const blackPlayer = players.find(p => p.id === game.blackPlayerId)
                                const isHomeWhite = whitePlayer?.teamId === match.homeTeamId

                                const homeWinRes: GameResult = isHomeWhite ? '1-0' : '0-1'
                                const awayWinRes: GameResult = isHomeWhite ? '0-1' : '1-0'
                                const drawRes: GameResult = '0.5-0.5'

                                const homePlayer = isHomeWhite ? whitePlayer : blackPlayer
                                const awayPlayer = isHomeWhite ? blackPlayer : whitePlayer

                                const isHomeWin = game.result === homeWinRes
                                const isDraw = game.result === drawRes
                                const isAwayWin = game.result === awayWinRes

                                return (
                                    <div
                                        key={game.id}
                                        style={{
                                            display: 'grid',
                                            gridTemplateColumns: '22px 1fr auto 1fr',
                                            alignItems: 'center',
                                            gap: '6px',
                                            padding: '6px 4px',
                                            borderRadius: '8px',
                                            background: gi % 2 === 0 ? 'rgba(255,255,255,0.01)' : 'transparent',
                                            marginBottom: '2px',
                                        }}
                                    >
                                        {/* Board # */}
                                        <div style={{
                                            width: '22px', height: '22px', borderRadius: '5px',
                                            background: 'rgba(37,99,235,0.12)',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            fontFamily: 'var(--font-mono)', fontSize: '10px', fontWeight: '800',
                                            color: '#2563eb',
                                        }}>
                                            {game.deskNumber}
                                        </div>

                                        {/* Home player */}
                                        <div style={{ minWidth: 0 }}>
                                            <div style={{
                                                fontSize: '11px', fontWeight: isHomeWin ? '700' : '500',
                                                color: isHomeWin ? 'var(--c-gold)' : 'var(--c-text1)',
                                                display: 'flex', alignItems: 'center', gap: '4px',
                                                overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
                                            }}>
                                                <span style={{
                                                    display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', flexShrink: 0,
                                                    background: isHomeWhite ? '#EEE' : '#222',
                                                    border: isHomeWhite ? '1.5px solid #888' : '1.5px solid #555',
                                                }} />
                                                {homePlayer?.name ?? '?'}
                                                {blackHandicapEnabled && !isHomeWhite && (
                                                    <span style={{
                                                        fontSize: '8px', fontWeight: '700', padding: '0 4px', borderRadius: '3px',
                                                        background: 'rgba(245,158,11,0.12)', color: 'var(--c-gold)',
                                                    }}>+{(blackHandicapValue * 100).toFixed(0)}%</span>
                                                )}
                                            </div>
                                        </div>

                                        {/* Result chips */}
                                        <div style={{ display: 'flex', gap: '3px', flexShrink: 0 }}>
                                            {([
                                                { label: '1-0', r: homeWinRes, active: isHomeWin },
                                                { label: '½', r: drawRes, active: isDraw },
                                                { label: '0-1', r: awayWinRes, active: isAwayWin },
                                            ] as { label: string; r: GameResult; active: boolean }[]).map(c => (
                                                <button
                                                    key={c.label}
                                                    disabled={isLocked}
                                                    onClick={e => { e.stopPropagation(); onResultChange(game.id, c.r, game.result) }}
                                                    style={{
                                                        padding: '3px 7px', borderRadius: '5px',
                                                        fontSize: '10px', fontWeight: '700',
                                                        border: c.active ? 'none' : '1px solid rgba(255,255,255,0.1)',
                                                        background: c.active
                                                            ? c.label === '½' ? 'rgba(59,130,246,0.3)' : c.label === '1-0' ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'
                                                            : 'rgba(255,255,255,0.04)',
                                                        color: c.active
                                                            ? c.label === '½' ? '#60A5FA' : c.label === '1-0' ? 'var(--c-green)' : 'var(--c-red)'
                                                            : 'var(--c-text3)',
                                                        cursor: isLocked ? 'not-allowed' : 'pointer',
                                                        opacity: isLocked ? 0.5 : 1,
                                                        transition: 'all 0.12s',
                                                        whiteSpace: 'nowrap',
                                                    }}
                                                >
                                                    {c.label}
                                                </button>
                                            ))}
                                        </div>

                                        {/* Away player */}
                                        <div style={{ minWidth: 0, textAlign: 'right' }}>
                                            <div style={{
                                                fontSize: '11px', fontWeight: isAwayWin ? '700' : '500',
                                                color: isAwayWin ? 'var(--c-gold)' : 'var(--c-text1)',
                                                display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px',
                                                overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
                                            }}>
                                                {blackHandicapEnabled && isHomeWhite && (
                                                    <span style={{
                                                        fontSize: '8px', fontWeight: '700', padding: '0 4px', borderRadius: '3px',
                                                        background: 'rgba(245,158,11,0.12)', color: 'var(--c-gold)',
                                                    }}>+{(blackHandicapValue * 100).toFixed(0)}%</span>
                                                )}
                                                {awayPlayer?.name ?? '?'}
                                                <span style={{
                                                    display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', flexShrink: 0,
                                                    background: isHomeWhite ? '#222' : '#EEE',
                                                    border: isHomeWhite ? '1.5px solid #555' : '1.5px solid #888',
                                                }} />
                                            </div>
                                        </div>
                                    </div>
                                )
                            })}

                            {/* Lock/Unlock footer */}
                            {(onLockRound || onUnlockRound) && roundId && (
                                <div style={{
                                    display: 'flex', justifyContent: 'flex-end', gap: '6px',
                                    marginTop: '8px', paddingTop: '8px',
                                    borderTop: '1px solid var(--c-border)',
                                }}>
                                    {isLocked ? (
                                        <button
                                            onClick={e => { e.stopPropagation(); onUnlockRound?.(roundId) }}
                                            style={{
                                                padding: '5px 12px', borderRadius: '7px', fontSize: '11px', fontWeight: '600',
                                                background: 'rgba(255,255,255,0.05)', border: '1px solid var(--c-border)',
                                                color: 'var(--c-text3)', cursor: 'pointer',
                                                display: 'flex', alignItems: 'center', gap: '5px',
                                            }}
                                        ><Unlock size={11} /> Unlock Round</button>
                                    ) : (
                                        <button
                                            onClick={e => {
                                                e.stopPropagation()
                                                if (confirm('Lock this round?')) onLockRound?.(roundId)
                                            }}
                                            style={{
                                                padding: '5px 12px', borderRadius: '7px', fontSize: '11px', fontWeight: '600',
                                                background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.2)',
                                                color: 'var(--c-red)', cursor: 'pointer',
                                                display: 'flex', alignItems: 'center', gap: '5px',
                                            }}
                                        ><Lock size={11} /> Lock Round</button>
                                    )}
                                </div>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Expand toggle hint */}
            <div
                onClick={() => setExpanded(e => !e)}
                style={{
                    padding: '4px', textAlign: 'center', cursor: 'pointer',
                    borderTop: expanded ? '1px solid var(--c-border)' : 'none',
                    color: 'var(--c-text3)',
                }}
            >
                {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </div>
        </motion.div>
    )
}
