import { useState } from 'react'
import { GitBranch, Trash2, Trophy, ChevronRight, CheckCircle } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useWorkspaceStore } from '../../../../stores/workspaceStore'
import type { GameResult, Round, Match, Team, Player } from '../../../../types'
import MatchCard from './MatchCard'

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function calcScore(match: Match, players: Player[]) {
    let home = 0, away = 0
    match.games.forEach(g => {
        const wp = players.find(p => p.id === g.whitePlayerId)
        if (g.result === '1-0') { if (wp?.teamId === match.homeTeamId) home++; else away++ }
        else if (g.result === '0-1') { if (wp?.teamId === match.homeTeamId) away++; else home++ }
        else if (g.result === '0.5-0.5') { home += 0.5; away += 0.5 }
    })
    const done = match.games.length > 0 && match.games.every(g => g.result !== null)
    return { home, away, done }
}

function roundLabel(round: Round, idx: number, total: number): string {
    if (round.bracketStage === 'grand_final') return '👑 Grand Final'
    if (round.bracketStage === 'reset') return '⚡ Reset'
    if (round.bracketStage === 'losers') return `LB R${idx + 1}`
    if (idx === total - 1) return '🏆 Final'
    if (idx === total - 2 && total > 2) return 'Semi-Final'
    if (idx === total - 3 && total > 3) return 'Quarter-Final'
    return `Round ${round.roundNumber || idx + 1}`
}

function roundAccent(round: Round): string {
    if (round.bracketStage === 'grand_final' || round.bracketStage === 'reset') return '#F59E0B'
    if (round.bracketStage === 'losers') return '#EF4444'
    return '#2563EB'
}

// ─────────────────────────────────────────────────────────────────────────────
// Compact match row (for the bracket overview panel)
// ─────────────────────────────────────────────────────────────────────────────

function MatchRow({
    match, teams, players, isActive, onClick,
}: {
    match: Match; teams: Team[]; players: Player[]; isActive: boolean; onClick: () => void
}) {
    const home = teams.find(t => t.id === match.homeTeamId)
    const away = match.awayTeamId ? teams.find(t => t.id === match.awayTeamId) : null
    const fmt = (n: number) => n % 1 === 0 ? String(n) : n.toFixed(1)

    const isPending = match.homeTeamId === '_pending'
    const isBye = !match.awayTeamId || match.awayTeamId === null
    const isTBD = match.awayTeamId === '_pending'

    if (isPending) {
        return (
            <div style={{
                padding: '8px 12px', borderRadius: '8px',
                border: '1px dashed rgba(255,255,255,0.06)',
                opacity: 0.3, fontSize: '11px', color: 'var(--c-text3)', fontStyle: 'italic',
            }}>TBD vs TBD</div>
        )
    }

    if (!home) return null

    if (isBye || isTBD) {
        return (
            <div style={{
                padding: '8px 12px', borderRadius: '8px',
                border: '1px dashed rgba(16,185,129,0.2)',
                background: 'rgba(16,185,129,0.03)',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                opacity: 0.75,
            }}>
                <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--c-text1)' }}>{home.name}</span>
                <span style={{
                    fontSize: '10px', fontWeight: '700', padding: '1px 8px', borderRadius: '20px',
                    background: isTBD ? 'rgba(255,255,255,0.06)' : 'rgba(16,185,129,0.12)',
                    color: isTBD ? 'var(--c-text3)' : 'var(--c-green)',
                }}>{isTBD ? 'TBD' : 'BYE'}</span>
            </div>
        )
    }

    const { home: hs, away: as_, done } = calcScore(match, players)
    const homeWins = done && hs > as_
    const awayWins = done && as_ > hs

    return (
        <button
            onClick={onClick}
            style={{
                width: '100%', padding: '10px 12px',
                background: isActive
                    ? 'rgba(37,99,235,0.12)'
                    : done ? 'rgba(255,255,255,0.02)' : 'transparent',
                border: `1px solid ${isActive ? 'rgba(37,99,235,0.4)' : done ? 'rgba(37,99,235,0.15)' : 'var(--c-border)'}`,
                borderRadius: '8px', cursor: 'pointer',
                display: 'grid', gridTemplateColumns: '1fr auto 1fr',
                alignItems: 'center', gap: '8px',
                transition: 'all 0.15s',
                textAlign: 'left',
            }}
        >
            {/* Home */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                <span style={{
                    fontSize: '12px', fontWeight: homeWins ? '800' : '600',
                    color: homeWins ? 'var(--c-gold)' : done && awayWins ? 'var(--c-text3)' : 'var(--c-text1)',
                    fontFamily: homeWins ? 'var(--font-head)' : 'inherit',
                    textDecoration: done && awayWins ? 'line-through' : 'none',
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                    {homeWins && '🏆 '}{home.code}
                </span>
            </div>

            {/* Score */}
            <div style={{
                fontFamily: 'var(--font-mono)', fontSize: '13px', fontWeight: '800',
                color: 'var(--c-text2)', whiteSpace: 'nowrap',
                opacity: !done && match.games.every(g => g.result === null) ? 0.3 : 1,
            }}>
                <span style={{ color: homeWins ? 'var(--c-gold)' : 'inherit' }}>{fmt(hs)}</span>
                {' — '}
                <span style={{ color: awayWins ? 'var(--c-gold)' : 'inherit' }}>{fmt(as_)}</span>
            </div>

            {/* Away */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px', overflow: 'hidden' }}>
                <span style={{
                    fontSize: '12px', fontWeight: awayWins ? '800' : '600',
                    color: awayWins ? 'var(--c-gold)' : done && homeWins ? 'var(--c-text3)' : 'var(--c-text1)',
                    fontFamily: awayWins ? 'var(--font-head)' : 'inherit',
                    textDecoration: done && homeWins ? 'line-through' : 'none',
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                    {awayWins && '🏆 '}{away?.code ?? '?'}
                </span>
                <ChevronRight size={12} color={isActive ? 'var(--c-purple)' : 'var(--c-text3)'} />
            </div>
        </button>
    )
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────────────────────────────────────────

export default function KnockoutRounds() {
    const activeTournament = useWorkspaceStore(s => s.getActiveTournament())
    const getWorkspaceTeams = useWorkspaceStore(s => s.getWorkspaceTeams)
    const getWorkspacePlayers = useWorkspaceStore(s => s.getWorkspacePlayers)
    const generateRounds = useWorkspaceStore(s => s.generateRounds)
    const clearRounds = useWorkspaceStore(s => s.clearRounds)
    const enterResult = useWorkspaceStore(s => s.enterResult)
    const lockRound = useWorkspaceStore(s => s.lockRound)
    const unlockRound = useWorkspaceStore(s => s.unlockRound)
    const setCurrentRound = useWorkspaceStore(s => s.setCurrentRound)

    const [activeRoundIdx, setActiveRoundIdx] = useState(0)
    const [activeMatchId, setActiveMatchId] = useState<string | null>(null)

    if (!activeTournament) return null

    const teams = getWorkspaceTeams(activeTournament.id)
    const players = getWorkspacePlayers(activeTournament.id)
    const rounds = activeTournament.rounds
    const isDouble = activeTournament.knockoutConfig?.doubleElim || false

    const handleResult = (gameId: string, result: GameResult, current: GameResult | null) => {
        enterResult(gameId, current === result ? null : result)
    }

    const selectRound = (idx: number) => {
        setActiveRoundIdx(idx)
        setActiveMatchId(null)
        setCurrentRound(idx)
    }

    const selectMatch = (match: Match) => {
        setActiveMatchId(prev => prev === match.id ? null : match.id)
    }

    const activeRound: Round | undefined = rounds[activeRoundIdx]
    const activeMatch = activeMatchId
        ? rounds.flatMap(r => r.matches).find(m => m.id === activeMatchId) ?? null
        : null
    const activeMatchRound = activeMatch
        ? rounds.find(r => r.matches.some(m => m.id === activeMatch.id)) ?? null
        : null

    // ── Empty State ─────────────────────────────────────────────────────────────
    if (rounds.length === 0) {
        return (
            <div style={{
                textAlign: 'center', padding: '80px 24px',
                background: 'var(--c-surface)',
                border: '2px dashed rgba(239,68,68,0.2)', borderRadius: '16px',
            }}>
                <div style={{
                    width: '64px', height: '64px', borderRadius: '16px',
                    background: 'linear-gradient(135deg, #EF4444, #B91C1C)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    margin: '0 auto 20px', boxShadow: '0 8px 32px rgba(239,68,68,0.3)',
                }}>
                    <Trophy size={28} color="white" />
                </div>
                <h3 style={{
                    fontFamily: 'var(--font-head)', fontSize: '20px', fontWeight: '800',
                    color: 'var(--c-text1)', marginBottom: '8px',
                }}>No Bracket Yet</h3>
                <p style={{
                    fontSize: '13px', color: 'var(--c-text3)', margin: '0 auto 24px', maxWidth: '340px',
                }}>
                    {teams.length > 0
                        ? `${teams.length} teams ready. Generate the ${isDouble ? 'double' : 'single'} elimination bracket.`
                        : 'Add teams to the tournament first.'}
                </p>
                <button onClick={() => generateRounds()} style={{
                    padding: '12px 28px', borderRadius: '10px',
                    background: 'linear-gradient(135deg, #EF4444, #B91C1C)',
                    border: 'none', color: 'white',
                    fontFamily: 'var(--font-head)', fontSize: '14px', fontWeight: '700',
                    cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px',
                    boxShadow: '0 4px 20px rgba(239,68,68,0.4)',
                }}>
                    <GitBranch size={16} /> Generate Bracket
                </button>
            </div>
        )
    }

    // ── Main Two-Column Layout ──────────────────────────────────────────────────
    return (
        <div>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                        width: '32px', height: '32px', borderRadius: '8px',
                        background: 'linear-gradient(135deg, #EF4444, #B91C1C)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxShadow: '0 4px 12px rgba(239,68,68,0.3)',
                    }}>
                        <GitBranch size={16} color="white" />
                    </div>
                    <div>
                        <h2 style={{ fontFamily: 'var(--font-head)', fontSize: '16px', fontWeight: '800', color: 'var(--c-text1)', margin: 0 }}>
                            {isDouble ? 'Double Elimination' : 'Single Elimination'}
                        </h2>
                        <div style={{ fontSize: '11px', color: 'var(--c-text3)', marginTop: '1px' }}>
                            {teams.length} teams · {rounds.length} rounds
                        </div>
                    </div>
                </div>
                <button
                    onClick={() => { if (confirm('Clear bracket?')) { clearRounds(); setCurrentRound(0); setActiveRoundIdx(0); setActiveMatchId(null) } }}
                    style={{
                        padding: '7px 12px', borderRadius: '8px',
                        background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
                        color: 'var(--c-red)', fontSize: '12px', fontWeight: '600', cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: '5px',
                    }}
                ><Trash2 size={12} /> Clear</button>
            </div>

            {/* Round Tabs */}
            <div style={{
                display: 'flex', gap: '4px', flexWrap: 'wrap',
                padding: '8px',
                background: 'var(--c-surface)', border: '1px solid var(--c-border)',
                borderRadius: '10px', marginBottom: '12px',
                overflowX: 'auto',
            }}>
                {rounds.map((round, i) => {
                    const isActive = i === activeRoundIdx
                    const accent = roundAccent(round)
                    const label = roundLabel(round, i, rounds.length)
                    const realM = round.matches.filter(m => m.awayTeamId && m.awayTeamId !== '_pending' && m.homeTeamId !== '_pending')
                    const isComplete = realM.length > 0 && realM.every(m => {
                        const { done } = calcScore(m, players)
                        return done
                    })

                    return (
                        <button
                            key={round.id}
                            onClick={() => selectRound(i)}
                            style={{
                                padding: '7px 14px', borderRadius: '8px', cursor: 'pointer', whiteSpace: 'nowrap',
                                background: isActive ? `${accent}20` : 'transparent',
                                border: `1px solid ${isActive ? `${accent}50` : 'transparent'}`,
                                color: isActive ? accent : 'var(--c-text3)',
                                fontFamily: 'var(--font-head)', fontSize: '12px', fontWeight: '700',
                                display: 'flex', alignItems: 'center', gap: '5px',
                                transition: 'all 0.15s',
                                boxShadow: isActive ? `0 0 10px ${accent}20` : 'none',
                            }}
                        >
                            {isComplete && !isActive && <CheckCircle size={10} color="var(--c-green)" />}
                            {label}
                        </button>
                    )
                })}
            </div>

            {/* Two-column: left = match list, right = detail */}
            <div
                className="knockout-rounds-split"
                style={{
                    display: 'grid',
                    gridTemplateColumns: activeMatchId ? '1fr 1fr' : '1fr',
                    gap: '12px',
                    alignItems: 'start',
                }}
            >
                {/* Left: Match List for active round */}
                {activeRound && (
                    <div style={{
                        background: 'var(--c-surface)', border: '1px solid var(--c-border)',
                        borderRadius: '12px', overflow: 'hidden',
                    }}>
                        {/* Round header */}
                        <div style={{
                            padding: '12px 14px',
                            borderBottom: '1px solid var(--c-border)',
                            background: `${roundAccent(activeRound)}08`,
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{
                                    fontFamily: 'var(--font-head)', fontSize: '13px', fontWeight: '800',
                                    color: roundAccent(activeRound),
                                }}>
                                    {roundLabel(activeRound, activeRoundIdx, rounds.length)}
                                </span>
                                {activeRound.isLocked && (
                                    <span style={{ fontSize: '11px', color: 'var(--c-text3)' }}>🔒</span>
                                )}
                            </div>
                            <span style={{ fontSize: '11px', color: 'var(--c-text3)' }}>
                                {activeRound.matches.length} matches
                            </span>
                        </div>

                        {/* Match rows */}
                        <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            {activeRound.matches.map(match => (
                                <MatchRow
                                    key={match.id}
                                    match={match}
                                    teams={teams}
                                    players={players}
                                    isActive={match.id === activeMatchId}
                                    onClick={() => selectMatch(match)}
                                />
                            ))}
                        </div>

                        {/* Round lock/unlock */}
                        <div style={{
                            padding: '10px 14px', borderTop: '1px solid var(--c-border)',
                            display: 'flex', justifyContent: 'flex-end',
                        }}>
                            {activeRound.isLocked ? (
                                <button onClick={() => unlockRound(activeRound.id)} style={{
                                    padding: '6px 12px', borderRadius: '7px', fontSize: '11px', fontWeight: '600',
                                    background: 'rgba(255,255,255,0.05)', border: '1px solid var(--c-border)',
                                    color: 'var(--c-text3)', cursor: 'pointer',
                                }}>🔓 Unlock Round</button>
                            ) : (
                                <button onClick={() => { if (confirm('Lock round?')) lockRound(activeRound.id) }} style={{
                                    padding: '6px 12px', borderRadius: '7px', fontSize: '11px', fontWeight: '600',
                                    background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)',
                                    color: 'var(--c-red)', cursor: 'pointer',
                                }}>🔒 Lock Round</button>
                            )}
                        </div>
                    </div>
                )}

                {/* Right: Match detail with inline result entry */}
                <AnimatePresence>
                    {activeMatch && activeMatchRound && (
                        <motion.div
                            key={activeMatch.id}
                            initial={{ opacity: 0, x: 16 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 16 }}
                            transition={{ duration: 0.18 }}
                        >
                            <MatchCard
                                match={activeMatch}
                                matchIndex={0}
                                teams={teams}
                                players={players}
                                isLocked={activeMatchRound.isLocked}
                                onResultChange={handleResult}
                                roundId={activeMatchRound.id}
                                onLockRound={lockRound}
                                onUnlockRound={unlockRound}
                                blackHandicapEnabled={activeTournament.blackHandicapEnabled}
                                blackHandicapValue={activeTournament.blackHandicapValue}
                                defaultExpanded={true}
                            />
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Hint */}
            {!activeMatchId && (
                <div style={{
                    textAlign: 'center', padding: '14px',
                    fontSize: '12px', color: 'var(--c-text3)',
                    marginTop: '8px',
                }}>
                    Select a match above to enter results
                </div>
            )}
        </div>
    )
}
