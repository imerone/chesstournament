import { useState, useEffect, useRef } from 'react'
import { Plus, Trash2, AlertTriangle, BarChart3, ChevronDown, ChevronRight } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTranslation } from '../../../../i18n'
import { useWorkspaceStore } from '../../../../stores/workspaceStore'
import type { GameResult } from '../../../../types'
import { calculateSwissTeamStandings } from '../../../../lib/standings'
import { getTotalSwissRounds } from '../../../../lib/swiss'
import MatchCard from './MatchCard'

export default function SwissRounds() {
    const { t } = useTranslation()
    const activeTournament = useWorkspaceStore(s => s.getActiveTournament())
    const getWorkspaceTeams = useWorkspaceStore(s => s.getWorkspaceTeams)
    const getWorkspacePlayers = useWorkspaceStore(s => s.getWorkspacePlayers)
    const generateNextSwissRound = useWorkspaceStore(s => s.generateNextSwissRound)
    const clearRounds = useWorkspaceStore(s => s.clearRounds)
    const enterResult = useWorkspaceStore(s => s.enterResult)
    const lockRound = useWorkspaceStore(s => s.lockRound)
    const unlockRound = useWorkspaceStore(s => s.unlockRound)
    const setCurrentRound = useWorkspaceStore(s => s.setCurrentRound)

    const [swissWarnings, setSwissWarnings] = useState<string[]>([])
    const [openRounds, setOpenRounds] = useState<Set<string>>(new Set())
    const [sidebarOpen, setSidebarOpen] = useState(true)
    const [fabTooltip, setFabTooltip] = useState(false)

    const fabRef = useRef<HTMLButtonElement>(null)
    const roundsCount = activeTournament?.rounds.length ?? 0
    const latestRoundId = roundsCount > 0 ? activeTournament!.rounds[roundsCount - 1].id : null

    // Always open latest round by default (called unconditionally to preserve Rules of Hooks)
    useEffect(() => {
        if (latestRoundId) {
            setOpenRounds(prev => {
                if (prev.has(latestRoundId)) return prev
                const next = new Set(prev)
                next.add(latestRoundId)
                return next
            })
        }
    }, [latestRoundId])

    if (!activeTournament) return null

    const teams = getWorkspaceTeams(activeTournament.id)
    const players = getWorkspacePlayers(activeTournament.id)
    const rounds = activeTournament.rounds
    const swissConfig = activeTournament.swiss
    const maxRounds = swissConfig
        ? getTotalSwissRounds(swissConfig)
        : Math.ceil(Math.log2(Math.max(teams.length, 2)))
    const currentRoundIndex = activeTournament.currentRoundIndex || 0
    void currentRoundIndex // kept for setCurrentRound calls

    // Check if all previous round results are resolved (non-null and not DISPUTED)
    const prevRound = rounds.length > 0 ? rounds[rounds.length - 1] : null
    const canGenerate = !prevRound || prevRound.matches.every(m =>
        !m.awayTeamId || m.awayTeamId === '_pending' || m.games.every(g => g.result !== null && g.result !== 'DISPUTED')
    )
    const isAtMax = rounds.length >= maxRounds

    const handleResultChange = (gameId: string, result: GameResult, current: GameResult | null) => {
        enterResult(gameId, current === result ? null : result)
    }

    const handleClear = () => {
        if (confirm('Clear all rounds? This cannot be undone.')) {
            clearRounds(); setCurrentRound(0); setSwissWarnings([])
        }
    }

    const handleGenerate = () => {
        if (!canGenerate) { setFabTooltip(true); setTimeout(() => setFabTooltip(false), 2500); return }
        const result = generateNextSwissRound()
        if (result.warnings?.length) setSwissWarnings(result.warnings)
        else setSwissWarnings([])
        if (!result.success && result.error) alert(result.error)
    }

    const toggleRound = (id: string) => {
        setOpenRounds(prev => {
            const next = new Set(prev)
            if (next.has(id)) next.delete(id); else next.add(id)
            return next
        })
    }

    // Standings
    const standings = rounds.length > 0
        ? calculateSwissTeamStandings(activeTournament, teams, players, 'all')
        : []

    const progressPct = maxRounds > 0 ? (rounds.length / maxRounds) * 100 : 0

    // ── Empty State ─────────────────────────────────────────────────────────────
    if (rounds.length === 0 && teams.length < 2) {
        return (
            <div style={{
                textAlign: 'center', padding: '80px 24px',
                background: 'var(--c-surface)',
                border: '2px dashed rgba(37,99,235,0.2)', borderRadius: '16px',
            }}>
                <div style={{
                    width: '64px', height: '64px', borderRadius: '16px',
                    background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    margin: '0 auto 20px',
                    boxShadow: '0 8px 32px rgba(37,99,235,0.3)',
                }}>
                    <BarChart3 size={28} color="white" />
                </div>
                <h3 style={{ fontFamily: 'var(--font-head)', fontSize: '20px', fontWeight: '800', color: 'var(--c-text1)', marginBottom: '8px' }}>
                    Add Teams First
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--c-text3)', maxWidth: '320px', margin: '0 auto' }}>
                    At least 2 teams are required to generate a Swiss round.
                </p>
            </div>
        )
    }

    return (
        <div style={{ position: 'relative' }}>
            {/* ── Sticky Header ─────────────────────────────────────────────────────── */}
            <div style={{
                position: 'sticky', top: 0, zIndex: 10,
                background: 'var(--bg-page)',
                backdropFilter: 'blur(12px)',
                borderBottom: '1px solid var(--c-border)',
                padding: '14px 0 12px',
                marginBottom: '16px',
            }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{
                            width: '32px', height: '32px', borderRadius: '8px',
                            background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            boxShadow: '0 4px 12px rgba(37,99,235,0.3)',
                        }}>
                            <BarChart3 size={16} color="white" />
                        </div>
                        <div>
                            <h2 style={{
                                fontFamily: 'var(--font-head)', fontSize: '16px', fontWeight: '800',
                                color: 'var(--c-text1)', margin: 0,
                            }}>{t.v3.common.swissSystemTitle}</h2>
                            <div style={{ fontSize: '11px', color: 'var(--c-text3)', marginTop: '1px' }}>
                                {t.v3.liveHall.roundLabel} {rounds.length} {t.v3.liveHall.of} {maxRounds}{swissConfig?.double ? ' · Double' : ''}
                            </div>
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        {rounds.length > 0 && (
                            <button onClick={handleClear} style={{
                                padding: '7px 12px', borderRadius: '8px',
                                background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
                                color: 'var(--c-red)', fontSize: '12px', fontWeight: '600', cursor: 'pointer',
                                display: 'flex', alignItems: 'center', gap: '5px',
                            }}><Trash2 size={12} /> {t.v3.rounds.clearResult}</button>
                        )}
                        <button onClick={() => setSidebarOpen(s => !s)} style={{
                            padding: '7px 12px', borderRadius: '8px',
                            background: sidebarOpen ? 'var(--c-purple-l)' : 'var(--c-surface2)',
                            border: '1px solid var(--c-border)',
                            color: sidebarOpen ? 'var(--c-purple)' : 'var(--c-text2)',
                            fontSize: '12px', fontWeight: '600', cursor: 'pointer',
                            display: 'flex', alignItems: 'center', gap: '5px',
                        }}><BarChart3 size={12} /> {t.v3.nav.standings}</button>
                    </div>
                </div>
                {/* Progress bar */}
                <div style={{ height: '3px', background: 'var(--c-border)', borderRadius: '2px', overflow: 'hidden' }}>
                    <motion.div
                        animate={{ width: `${progressPct}%` }}
                        transition={{ duration: 0.5, ease: 'easeOut' }}
                        style={{ height: '100%', background: 'linear-gradient(90deg, #2563eb, #3b82f6)', borderRadius: '2px' }}
                    />
                </div>
            </div>

            {/* ── Warnings ──────────────────────────────────────────────────────────── */}
            <AnimatePresence>
                {swissWarnings.length > 0 && (
                    <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        style={{
                            padding: '12px 16px', borderRadius: '10px', marginBottom: '14px',
                            background: 'rgba(245,158,11,0.07)',
                            border: '1px solid rgba(245,158,11,0.2)',
                            borderLeft: '3px solid var(--c-gold)',
                        }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                            <AlertTriangle size={14} color="var(--c-gold)" />
                            <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--c-gold)' }}>
                                Pairing Warnings
                            </span>
                        </div>
                        <ul style={{ margin: 0, paddingLeft: '18px' }}>
                            {swissWarnings.map((w, i) => (
                                <li key={i} style={{ fontSize: '11px', color: 'var(--c-text2)', marginBottom: '2px' }}>{w}</li>
                            ))}
                        </ul>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ── Main Layout ───────────────────────────────────────────────────────── */}
            <div
                className="swiss-rounds-split"
                style={{
                    display: 'grid',
                    gridTemplateColumns: sidebarOpen ? '1fr 256px' : '1fr',
                    gap: '16px',
                    alignItems: 'start',
                    transition: 'grid-template-columns 0.2s',
                }}
            >
                {/* Left: Rounds */}
                <div>
                    {rounds.length === 0 ? (
                        /* Empty rounds CTA */
                        <div style={{
                            textAlign: 'center', padding: '60px 24px',
                            background: 'var(--c-surface)',
                            border: '2px dashed rgba(37,99,235,0.15)', borderRadius: '14px',
                        }}>
                            <BarChart3 size={36} color="rgba(37,99,235,0.4)" style={{ marginBottom: '16px' }} />
                            <h3 style={{ fontFamily: 'var(--font-head)', fontSize: '16px', fontWeight: '700', color: 'var(--c-text1)', marginBottom: '8px' }}>
                                No Rounds Yet
                            </h3>
                            <p style={{ fontSize: '12px', color: 'var(--c-text3)', marginBottom: '20px' }}>
                                Start the tournament by generating Round 1. Up to {maxRounds} rounds.
                            </p>
                            <button onClick={handleGenerate} style={{
                                padding: '12px 24px', borderRadius: '10px',
                                background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                                border: 'none', color: 'white',
                                fontFamily: 'var(--font-head)', fontSize: '14px', fontWeight: '700',
                                cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px',
                                boxShadow: '0 4px 16px rgba(37,99,235,0.4)',
                            }}>
                                <Plus size={16} /> Generate Round 1
                            </button>
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {rounds.map((round, ri) => {
                                const isOpen = openRounds.has(round.id)
                                const realMatches = round.matches.filter(m => m.awayTeamId && m.awayTeamId !== '_pending')
                                const doneMatches = realMatches.filter(m => m.games.length > 0 && m.games.every(g => g.result !== null))
                                const isComplete = realMatches.length > 0 && doneMatches.length === realMatches.length
                                const isLatest = ri === rounds.length - 1

                                return (
                                    <motion.div
                                        key={round.id}
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: ri * 0.05 }}
                                        style={{
                                            background: 'var(--c-surface)',
                                            border: `1px solid ${isLatest ? 'rgba(37,99,235,0.25)' : 'var(--c-border)'}`,
                                            borderRadius: '12px', overflow: 'hidden',
                                        }}
                                    >
                                        {/* Round header */}
                                        <button
                                            onClick={() => { toggleRound(round.id); setCurrentRound(ri) }}
                                            style={{
                                                width: '100%', padding: '14px 16px',
                                                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                                background: isLatest ? 'rgba(37,99,235,0.05)' : 'transparent',
                                                border: 'none', cursor: 'pointer',
                                            }}
                                        >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                                <div style={{
                                                    width: '28px', height: '28px', borderRadius: '7px',
                                                    background: isComplete ? 'rgba(16,185,129,0.15)' : isLatest ? 'rgba(37,99,235,0.2)' : 'rgba(255,255,255,0.06)',
                                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: '800',
                                                    color: isComplete ? 'var(--c-green)' : isLatest ? '#2563eb' : 'var(--c-text3)',
                                                }}>
                                                    {isComplete ? '✓' : ri + 1}
                                                </div>
                                                <div style={{ textAlign: 'left' }}>
                                                    <div style={{
                                                        fontFamily: 'var(--font-head)', fontSize: '13px', fontWeight: '700',
                                                        color: 'var(--c-text1)',
                                                    }}>
                                                        Round {ri + 1}
                                                        {round.isLocked && <span style={{ marginLeft: '6px', fontSize: '10px', color: 'var(--c-text3)' }}>🔒</span>}
                                                        {isLatest && !isComplete && (
                                                            <span style={{
                                                                marginLeft: '8px', padding: '1px 8px', borderRadius: '20px',
                                                                fontSize: '9px', fontWeight: '700',
                                                                background: 'rgba(239,68,68,0.12)', color: 'var(--c-red)',
                                                            }}>
                                                                <span style={{
                                                                    display: 'inline-block', width: '5px', height: '5px',
                                                                    borderRadius: '50%', background: 'var(--c-red)',
                                                                    marginRight: '4px',
                                                                    animation: 'pulse-dot 1.2s ease-in-out infinite',
                                                                }} />LIVE
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div style={{ fontSize: '10px', color: 'var(--c-text3)', marginTop: '1px' }}>
                                                        {doneMatches.length}/{realMatches.length} matches complete
                                                    </div>
                                                </div>
                                            </div>
                                            {isOpen ? <ChevronDown size={16} color="var(--c-text3)" /> : <ChevronRight size={16} color="var(--c-text3)" />}
                                        </button>

                                        {/* Match grid */}
                                        <AnimatePresence>
                                            {isOpen && (
                                                <motion.div
                                                    initial={{ height: 0, opacity: 0 }}
                                                    animate={{ height: 'auto', opacity: 1 }}
                                                    exit={{ height: 0, opacity: 0 }}
                                                    transition={{ duration: 0.2 }}
                                                    style={{ overflow: 'hidden' }}
                                                >
                                                    <div className="rounds-grid" style={{
                                                        padding: '12px',
                                                        borderTop: '1px solid var(--c-border)',
                                                    }}>
                                                        {round.matches.map((match, mi) => (
                                                            <MatchCard
                                                                key={match.id}
                                                                match={match}
                                                                matchIndex={mi}
                                                                teams={teams}
                                                                players={players}
                                                                isLocked={round.isLocked}
                                                                onResultChange={handleResultChange}
                                                                roundId={round.id}
                                                                onLockRound={lockRound}
                                                                onUnlockRound={unlockRound}
                                                                blackHandicapEnabled={activeTournament.blackHandicapEnabled}
                                                                blackHandicapValue={activeTournament.blackHandicapValue}
                                                            />
                                                        ))}
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </motion.div>
                                )
                            })}
                        </div>
                    )}
                </div>

                {/* Right: Standings sidebar */}
                {sidebarOpen && (
                    <motion.div
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 20 }}
                        style={{
                            position: 'sticky', top: '80px',
                            background: 'var(--c-surface)',
                            border: '1px solid var(--c-border)',
                            borderRadius: '12px', overflow: 'hidden',
                        }}
                    >
                        <div style={{
                            padding: '12px 14px',
                            borderBottom: '1px solid var(--c-border)',
                            display: 'flex', alignItems: 'center', gap: '8px',
                            background: 'rgba(37,99,235,0.06)',
                        }}>
                            <BarChart3 size={14} color="var(--c-purple)" />
                            <span style={{
                                fontFamily: 'var(--font-head)', fontSize: '12px', fontWeight: '700',
                                color: 'var(--c-text1)',
                            }}>Live Standings</span>
                        </div>
                        <table style={{ width: '100%', fontSize: '11px', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr>
                                    {['#', 'Team', 'Pts', 'W-D-L', 'BH'].map(h => (
                                        <th key={h} style={{
                                            padding: '8px 10px', textAlign: h === '#' || h === 'Pts' || h === 'BH' ? 'center' : 'left',
                                            fontSize: '9px', fontWeight: '700', color: 'var(--c-text3)',
                                            textTransform: 'uppercase', letterSpacing: '0.06em',
                                            borderBottom: '1px solid var(--c-border)',
                                        }}>{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {standings.length === 0 ? (
                                    <tr><td colSpan={5} style={{ padding: '20px', textAlign: 'center', color: 'var(--c-text3)', fontSize: '11px', fontStyle: 'italic' }}>No results yet</td></tr>
                                ) : standings.map((s, i) => (
                                    <tr key={s.teamId} style={{
                                        background: i % 2 === 0 ? 'rgba(255,255,255,0.01)' : 'transparent',
                                        borderBottom: '1px solid var(--c-border)',
                                    }}>
                                        <td style={{ padding: '7px 10px', textAlign: 'center', fontWeight: '800', color: i < 3 ? 'var(--c-gold)' : 'var(--c-text3)', fontFamily: 'var(--font-mono)' }}>
                                            {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : s.rank}
                                        </td>
                                        <td style={{ padding: '7px 10px', fontWeight: '600', color: 'var(--c-text1)' }}>
                                            {s.teamCode}
                                        </td>
                                        <td style={{ padding: '7px 10px', textAlign: 'center', fontWeight: '800', color: 'var(--c-purple)', fontFamily: 'var(--font-mono)' }}>
                                            {s.points}
                                        </td>
                                        <td style={{ padding: '7px 10px', textAlign: 'center', color: 'var(--c-text3)', fontFamily: 'var(--font-mono)', fontSize: '10px' }}>
                                            {s.matchWins ?? 0}-{s.matchDraws ?? 0}-{s.matchLosses ?? 0}
                                        </td>
                                        <td style={{ padding: '7px 10px', textAlign: 'center', color: 'var(--c-text3)', fontFamily: 'var(--font-mono)' }}>
                                            {s.buchholz != null ? s.buchholz.toFixed(1) : '—'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </motion.div>
                )}
            </div>

            {/* ── Floating FAB ──────────────────────────────────────────────────────── */}
            <div style={{ position: 'fixed', bottom: '32px', right: '32px', zIndex: 50 }}>
                <AnimatePresence>
                    {fabTooltip && (
                        <motion.div
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            style={{
                                position: 'absolute', bottom: '56px', right: 0,
                                background: 'rgba(245,158,11,0.12)',
                                border: '1px solid rgba(245,158,11,0.3)',
                                borderRadius: '8px', padding: '8px 12px',
                                fontSize: '11px', fontWeight: '600', color: 'var(--c-gold)',
                                whiteSpace: 'nowrap',
                            }}
                        >
                            ⚠ Enter all results first
                        </motion.div>
                    )}
                </AnimatePresence>
                <motion.button
                    ref={fabRef}
                    onClick={handleGenerate}
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.96 }}
                    style={{
                        padding: '14px 22px',
                        background: isAtMax || !canGenerate
                            ? 'rgba(255,255,255,0.06)'
                            : 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                        border: isAtMax || !canGenerate ? '1px solid var(--c-border)' : 'none',
                        borderRadius: '12px',
                        color: isAtMax || !canGenerate ? 'var(--c-text3)' : 'white',
                        fontFamily: 'var(--font-head)', fontSize: '13px', fontWeight: '700',
                        cursor: isAtMax ? 'not-allowed' : 'pointer',
                        display: 'flex', alignItems: 'center', gap: '8px',
                        boxShadow: canGenerate && !isAtMax ? '0 8px 32px rgba(37,99,235,0.5)' : 'none',
                        transition: 'all 0.2s',
                    }}
                    disabled={isAtMax}
                    title={isAtMax ? `Maximum ${maxRounds} rounds reached` : !canGenerate ? 'Enter all results first' : ''}
                >
                    <Plus size={16} />
                    {isAtMax ? `Max ${maxRounds} Rounds` : `Generate Round ${rounds.length + 1}`}
                </motion.button>
            </div>
        </div>
    )
}
