import { useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Lock, Unlock } from 'lucide-react'
import type { Match, Team, Player, GameResult } from '../../../../types'

interface ResultDrawerProps {
    match: Match | null
    roundId: string
    teams: Team[]
    players: Player[]
    isLocked: boolean
    blackHandicapEnabled?: boolean
    blackHandicapValue?: number
    onResultChange: (gameId: string, result: GameResult, currentResult: GameResult | null) => void
    onLockRound: (roundId: string) => void
    onUnlockRound: (roundId: string) => void
    onClose: () => void
}

export default function ResultDrawer({
    match, roundId, teams, players, isLocked,
    blackHandicapEnabled, blackHandicapValue = 0.1,
    onResultChange, onLockRound, onUnlockRound, onClose,
}: ResultDrawerProps) {
    const drawerRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
        window.addEventListener('keydown', handleKey)
        return () => window.removeEventListener('keydown', handleKey)
    }, [onClose])

    const homeTeam = match ? teams.find(t => t.id === match.homeTeamId) : null
    const awayTeam = match?.awayTeamId ? teams.find(t => t.id === match.awayTeamId) : null

    // Compute running score
    let homeScore = 0
    let awayScore = 0
    if (match) {
        match.games.forEach(game => {
            const wp = players.find(p => p.id === game.whitePlayerId)
            if (game.result === '1-0') {
                if (wp?.teamId === match.homeTeamId) homeScore += 1; else awayScore += 1
            } else if (game.result === '0-1') {
                if (wp?.teamId === match.homeTeamId) awayScore += 1; else homeScore += 1
            } else if (game.result === '0.5-0.5') {
                homeScore += 0.5; awayScore += 0.5
            }
        })
    }

    const formatScore = (s: number) => s % 1 === 0 ? s.toString() : s.toFixed(1)

    const handleLock = () => {
        if (confirm('Lock this round? Results cannot be changed until unlocked.')) {
            onLockRound(roundId)
            onClose()
        }
    }

    return (
        <AnimatePresence>
            {match && (
                <>
                    {/* Backdrop */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        onClick={onClose}
                        style={{
                            position: 'fixed', inset: 0,
                            background: 'rgba(0,0,0,0.6)',
                            backdropFilter: 'blur(4px)',
                            zIndex: 200,
                        }}
                    />

                    {/* Drawer */}
                    <motion.div
                        ref={drawerRef}
                        initial={{ x: '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '100%' }}
                        transition={{ type: 'spring', stiffness: 320, damping: 32, mass: 0.8 }}
                        style={{
                            position: 'fixed', top: 0, right: 0, bottom: 0, width: 'min(420px, 100vw)',
                            background: 'var(--bg-surface, var(--c-surface))',
                            borderLeft: '1px solid var(--c-border2)',
                            zIndex: 201,
                            display: 'flex', flexDirection: 'column',
                            overflow: 'hidden',
                        }}
                    >
                        {/* Header */}
                        <div style={{
                            padding: '20px 24px',
                            borderBottom: '1px solid var(--c-border)',
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            background: 'rgba(37,99,235,0.06)',
                        }}>
                            <div>
                                <div style={{
                                    fontFamily: 'var(--font-head)',
                                    fontSize: '16px', fontWeight: '700',
                                    color: 'var(--c-text1)',
                                    letterSpacing: '-0.01em',
                                }}>
                                    {homeTeam?.name ?? '—'} vs {awayTeam?.name ?? (match.awayTeamId === null ? 'BYE' : 'TBD')}
                                </div>
                                <div style={{ fontSize: '12px', color: 'var(--c-text3)', marginTop: '2px' }}>
                                    {match.games.length} boards • {isLocked ? '🔒 Locked' : 'Result entry'}
                                </div>
                            </div>
                            <button onClick={onClose} style={{
                                background: 'rgba(255,255,255,0.06)', border: '1px solid var(--c-border)',
                                borderRadius: '8px', width: '32px', height: '32px',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                cursor: 'pointer', color: 'var(--c-text2)',
                            }}>
                                <X size={16} />
                            </button>
                        </div>

                        {/* Score Display */}
                        <div style={{
                            padding: '16px 24px',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '16px',
                            borderBottom: '1px solid var(--c-border)',
                            background: 'rgba(0,0,0,0.2)',
                        }}>
                            <div style={{ textAlign: 'right', flex: 1 }}>
                                <div style={{
                                    fontFamily: 'var(--font-head)',
                                    fontSize: '13px', fontWeight: '700',
                                    color: homeScore > awayScore ? 'var(--c-gold)' : 'var(--c-text2)',
                                    textTransform: 'uppercase', letterSpacing: '0.05em',
                                }}>{homeTeam?.code}</div>
                            </div>
                            <div style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '28px', fontWeight: '800',
                                color: 'var(--c-text1)',
                                letterSpacing: '-0.02em',
                                display: 'flex', gap: '10px', alignItems: 'center',
                            }}>
                                <span style={{ color: homeScore > awayScore ? 'var(--c-gold)' : 'var(--c-text1)' }}>
                                    {formatScore(homeScore)}
                                </span>
                                <span style={{ color: 'var(--c-text3)', fontSize: '20px' }}>—</span>
                                <span style={{ color: awayScore > homeScore ? 'var(--c-gold)' : 'var(--c-text1)' }}>
                                    {formatScore(awayScore)}
                                </span>
                            </div>
                            <div style={{ textAlign: 'left', flex: 1 }}>
                                <div style={{
                                    fontFamily: 'var(--font-head)',
                                    fontSize: '13px', fontWeight: '700',
                                    color: awayScore > homeScore ? 'var(--c-gold)' : 'var(--c-text2)',
                                    textTransform: 'uppercase', letterSpacing: '0.05em',
                                }}>{awayTeam?.code}</div>
                            </div>
                        </div>

                        {/* Board List */}
                        <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px' }}>
                            {match.games.map((game, idx) => {
                                const whitePlayer = players.find(p => p.id === game.whitePlayerId)
                                const blackPlayer = players.find(p => p.id === game.blackPlayerId)
                                const isHomeWhite = whitePlayer?.teamId === match.homeTeamId

                                const homeWinResult: GameResult = isHomeWhite ? '1-0' : '0-1'
                                const awayWinResult: GameResult = isHomeWhite ? '0-1' : '1-0'
                                const drawResult: GameResult = '0.5-0.5'

                                const homePlayer = isHomeWhite ? whitePlayer : blackPlayer
                                const awayPlayer = isHomeWhite ? blackPlayer : whitePlayer

                                const isHomeWin = game.result === homeWinResult
                                const isDraw = game.result === drawResult
                                const isAwayWin = game.result === awayWinResult

                                return (
                                    <motion.div
                                        key={game.id}
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: idx * 0.04 }}
                                        style={{
                                            display: 'grid',
                                            gridTemplateColumns: '28px 1fr auto 1fr',
                                            gap: '8px',
                                            alignItems: 'center',
                                            padding: '12px 10px',
                                            marginBottom: '4px',
                                            background: 'rgba(255,255,255,0.02)',
                                            borderRadius: '8px',
                                            border: '1px solid var(--c-border)',
                                            transition: 'border-color 0.2s',
                                        }}
                                    >
                                        {/* Board # */}
                                        <div style={{
                                            width: '24px', height: '24px', borderRadius: '6px',
                                            background: 'rgba(37,99,235,0.15)',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: '700',
                                            color: '#2563eb',
                                        }}>
                                            {game.deskNumber}
                                        </div>

                                        {/* Home Player */}
                                        <div>
                                            <div style={{
                                                fontSize: '12px', fontWeight: '600',
                                                color: isHomeWin ? 'var(--c-gold)' : 'var(--c-text1)',
                                                display: 'flex', alignItems: 'center', gap: '5px',
                                            }}>
                                                <span style={{
                                                    display: 'inline-block', width: '8px', height: '8px',
                                                    borderRadius: '50%',
                                                    background: isHomeWhite ? '#FFFFFF' : '#1a1a2e',
                                                    border: isHomeWhite ? '1.5px solid #94A3B8' : '1.5px solid #475569',
                                                    flexShrink: 0,
                                                }} />
                                                {homePlayer?.name ?? '—'}
                                                {blackHandicapEnabled && !isHomeWhite && (
                                                    <span style={{
                                                        fontSize: '9px', fontWeight: '700', padding: '1px 4px',
                                                        borderRadius: '4px', background: 'rgba(245,158,11,0.15)',
                                                        color: 'var(--c-gold)',
                                                    }}>♟+{(blackHandicapValue * 100).toFixed(0)}%</span>
                                                )}
                                            </div>
                                        </div>

                                        {/* Result Chips */}
                                        <div style={{ display: 'flex', gap: '4px' }}>
                                            {([
                                                { label: '1-0', r: homeWinResult, active: isHomeWin },
                                                { label: '½', r: drawResult, active: isDraw },
                                                { label: '0-1', r: awayWinResult, active: isAwayWin },
                                            ] as { label: string; r: GameResult; active: boolean }[]).map(({ label, r, active }) => (
                                                <button
                                                    key={label}
                                                    disabled={isLocked}
                                                    onClick={() => onResultChange(game.id, r, game.result)}
                                                    style={{
                                                        padding: '4px 8px',
                                                        borderRadius: '6px',
                                                        fontSize: '11px', fontWeight: '700',
                                                        border: active ? 'none' : '1px solid var(--c-border2)',
                                                        background: active
                                                            ? (label === '½' ? 'rgba(59,130,246,0.25)' : label === '1-0' ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.25)')
                                                            : 'rgba(255,255,255,0.04)',
                                                        color: active
                                                            ? (label === '½' ? '#60A5FA' : label === '1-0' ? 'var(--c-green)' : 'var(--c-red)')
                                                            : 'var(--c-text3)',
                                                        cursor: isLocked ? 'not-allowed' : 'pointer',
                                                        transition: 'all 0.15s',
                                                        opacity: isLocked ? 0.5 : 1,
                                                    }}
                                                >
                                                    {label}
                                                </button>
                                            ))}
                                        </div>

                                        {/* Away Player */}
                                        <div style={{ textAlign: 'right' }}>
                                            <div style={{
                                                fontSize: '12px', fontWeight: '600',
                                                color: isAwayWin ? 'var(--c-gold)' : 'var(--c-text1)',
                                                display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '5px',
                                            }}>
                                                {blackHandicapEnabled && isHomeWhite && (
                                                    <span style={{
                                                        fontSize: '9px', fontWeight: '700', padding: '1px 4px',
                                                        borderRadius: '4px', background: 'rgba(245,158,11,0.15)',
                                                        color: 'var(--c-gold)',
                                                    }}>♟+{(blackHandicapValue * 100).toFixed(0)}%</span>
                                                )}
                                                {awayPlayer?.name ?? '—'}
                                                <span style={{
                                                    display: 'inline-block', width: '8px', height: '8px',
                                                    borderRadius: '50%',
                                                    background: isHomeWhite ? '#1a1a2e' : '#FFFFFF',
                                                    border: isHomeWhite ? '1.5px solid #475569' : '1.5px solid #94A3B8',
                                                    flexShrink: 0,
                                                }} />
                                            </div>
                                        </div>
                                    </motion.div>
                                )
                            })}
                        </div>

                        {/* Footer: Lock/Unlock */}
                        <div style={{
                            padding: '16px 24px',
                            borderTop: '1px solid var(--c-border)',
                            display: 'flex', gap: '10px',
                        }}>
                            {isLocked ? (
                                <button onClick={() => onUnlockRound(roundId)} style={{
                                    flex: 1, padding: '12px',
                                    background: 'rgba(255,255,255,0.06)',
                                    border: '1px solid var(--c-border2)',
                                    borderRadius: '8px', cursor: 'pointer',
                                    color: 'var(--c-text2)', fontSize: '13px', fontWeight: '600',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                                }}>
                                    <Unlock size={14} /> Unlock Round
                                </button>
                            ) : (
                                <button onClick={handleLock} style={{
                                    flex: 1, padding: '12px',
                                    background: 'rgba(239,68,68,0.1)',
                                    border: '1px solid rgba(239,68,68,0.3)',
                                    borderRadius: '8px', cursor: 'pointer',
                                    color: 'var(--c-red)', fontSize: '13px', fontWeight: '600',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                                }}>
                                    <Lock size={14} /> Lock Round
                                </button>
                            )}
                            <button onClick={onClose} style={{
                                padding: '12px 20px',
                                background: 'transparent',
                                border: '1px solid var(--c-border)',
                                borderRadius: '8px', cursor: 'pointer',
                                color: 'var(--c-text3)', fontSize: '13px', fontWeight: '600',
                            }}>Close</button>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    )
}
