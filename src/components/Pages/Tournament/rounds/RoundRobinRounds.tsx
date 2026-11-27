import { useState } from 'react'
import { RefreshCw, Trash2, CheckCircle } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTranslation } from '../../../../i18n'
import { useWorkspaceStore } from '../../../../stores/workspaceStore'
import type { GameResult, Team } from '../../../../types'
import MatchCard from './MatchCard'

// ─────────────────────────────────────────────────────────────────────────────
// CROSSHATCH GRID
// ─────────────────────────────────────────────────────────────────────────────

interface CrosshatchProps {
    teams: Team[]
    rounds: { homeTeamId: string; awayTeamId: string | null; homeScore: number; awayScore: number; done: boolean }[]
}

function CrosshatchGrid({ teams, rounds }: CrosshatchProps) {
    // Build result map: "homeId_awayId" → cell color
    const resultMap = new Map<string, 'home' | 'away' | 'draw' | 'pending'>()
    rounds.forEach(r => {
        if (!r.awayTeamId || r.awayTeamId === '_pending') return
        const key = `${r.homeTeamId}_${r.awayTeamId}`
        if (!r.done) {
            resultMap.set(key, 'pending')
        } else if (r.homeScore > r.awayScore) {
            resultMap.set(key, 'home')
        } else if (r.awayScore > r.homeScore) {
            resultMap.set(key, 'away')
        } else {
            resultMap.set(key, 'draw')
        }
    })

    const cellColor = (v: 'home' | 'away' | 'draw' | 'pending' | undefined) => {
        switch (v) {
            case 'home': return { bg: 'rgba(16,185,129,0.2)', color: 'var(--c-green)', label: 'W' }
            case 'away': return { bg: 'rgba(239,68,68,0.2)', color: 'var(--c-red)', label: 'L' }
            case 'draw': return { bg: 'rgba(148,163,184,0.12)', color: 'var(--c-text3)', label: 'D' }
            default: return { bg: 'rgba(255,255,255,0.03)', color: 'var(--c-text3)', label: '·' }
        }
    }

    const CELL = 36
    const HEAD = 80

    return (
        <div style={{ overflowX: 'auto', marginTop: '4px' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: '11px' }}>
                <thead>
                    <tr>
                        <th style={{ width: `${HEAD}px`, minWidth: `${HEAD}px`, padding: '6px 8px', textAlign: 'left', color: 'var(--c-text3)', fontWeight: '700', fontSize: '10px' }}>Team</th>
                        {teams.map(t => (
                            <th key={t.id} style={{
                                width: `${CELL}px`, minWidth: `${CELL}px`, padding: '6px 4px',
                                textAlign: 'center', fontFamily: 'var(--font-head)',
                                fontSize: '10px', fontWeight: '700', color: 'var(--c-text2)',
                            }}>{t.code}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {teams.map((rowTeam, ri) => (
                        <tr key={rowTeam.id}>
                            <td style={{
                                padding: '4px 8px',
                                fontFamily: 'var(--font-head)', fontSize: '11px', fontWeight: '700',
                                color: 'var(--c-text1)', whiteSpace: 'nowrap',
                            }}>{rowTeam.code}</td>
                            {teams.map((colTeam, ci) => {
                                if (ri === ci) return (
                                    <td key={colTeam.id} style={{
                                        width: `${CELL}px`, height: `${CELL}px`, textAlign: 'center',
                                        background: 'rgba(255,255,255,0.03)',
                                    }}>
                                        <span style={{ color: 'var(--c-text3)' }}>—</span>
                                    </td>
                                )
                                const val = resultMap.get(`${rowTeam.id}_${colTeam.id}`)
                                const { bg, color, label } = cellColor(val)
                                return (
                                    <td key={colTeam.id} style={{
                                        width: `${CELL}px`, height: `${CELL}px`, textAlign: 'center',
                                        background: bg, color, fontWeight: '700',
                                        border: '1px solid var(--c-border)',
                                        transition: 'background 0.2s',
                                        cursor: 'default',
                                    }}>{label}</td>
                                )
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
            <div style={{ display: 'flex', gap: '12px', marginTop: '10px', fontSize: '10px' }}>
                {[
                    { bg: 'rgba(16,185,129,0.2)', color: 'var(--c-green)', label: 'W = Home Win' },
                    { bg: 'rgba(239,68,68,0.2)', color: 'var(--c-red)', label: 'L = Away Win' },
                    { bg: 'rgba(148,163,184,0.12)', color: 'var(--c-text3)', label: 'D = Draw' },
                    { bg: 'rgba(255,255,255,0.03)', color: 'var(--c-text3)', label: '· = Pending' },
                ].map(k => (
                    <span key={k.label} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <span style={{ display: 'inline-block', width: '12px', height: '12px', borderRadius: '3px', background: k.bg, border: '1px solid var(--c-border)' }} />
                        <span style={{ color: 'var(--c-text3)' }}>{k.label}</span>
                    </span>
                ))}
            </div>
        </div>
    )
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN ROUND ROBIN VIEW
// ─────────────────────────────────────────────────────────────────────────────

export default function RoundRobinRounds() {
    const { t } = useTranslation()
    const activeTournament = useWorkspaceStore(s => s.getActiveTournament())
    const getWorkspaceTeams = useWorkspaceStore(s => s.getWorkspaceTeams)
    const getWorkspacePlayers = useWorkspaceStore(s => s.getWorkspacePlayers)
    const generateRounds = useWorkspaceStore(s => s.generateRounds)
    const clearRounds = useWorkspaceStore(s => s.clearRounds)
    const enterResult = useWorkspaceStore(s => s.enterResult)
    const lockRound = useWorkspaceStore(s => s.lockRound)
    const unlockRound = useWorkspaceStore(s => s.unlockRound)
    const setCurrentRound = useWorkspaceStore(s => s.setCurrentRound)

    const [showGrid, setShowGrid] = useState(false)

    if (!activeTournament) return null

    const teams = getWorkspaceTeams(activeTournament.id)
    const players = getWorkspacePlayers(activeTournament.id)
    const rounds = activeTournament.rounds
    const currentRoundIndex = activeTournament.currentRoundIndex || 0
    const currentRound = rounds[currentRoundIndex]

    const handleResultChange = (gameId: string, result: GameResult, current: GameResult | null) => {
        enterResult(gameId, current === result ? null : result)
    }

    // Stats
    const totalMatches = rounds.reduce((s, r) => s + r.matches.filter(m => m.awayTeamId && m.awayTeamId !== '_pending').length, 0)
    const completedMatches = rounds.reduce((s, r) => s + r.matches.filter(m =>
        m.awayTeamId && m.awayTeamId !== '_pending' && m.games.length > 0 && m.games.every(g => g.result !== null)
    ).length, 0)
    const progressPct = totalMatches > 0 ? (completedMatches / totalMatches) * 100 : 0

    // Color balance per team in current round
    const colorBalance = teams.map(team => {
        let whites = 0, blacks = 0
        rounds.forEach(r => r.matches.forEach(m => {
            m.games.forEach(g => {
                const wp = players.find(p => p.id === g.whitePlayerId)
                const bp = players.find(p => p.id === g.blackPlayerId)
                if (wp?.teamId === team.id) whites++
                if (bp?.teamId === team.id) blacks++
            })
        }))
        return { team, whites, blacks }
    })

    // Crosshatch data
    const crosshatchData = rounds.flatMap(r => r.matches.map(m => {
        let homeScore = 0, awayScore = 0
        m.games.forEach(g => {
            const wp = players.find(p => p.id === g.whitePlayerId)
            if (g.result === '1-0') { if (wp?.teamId === m.homeTeamId) homeScore++; else awayScore++ }
            else if (g.result === '0-1') { if (wp?.teamId === m.homeTeamId) awayScore++; else homeScore++ }
            else if (g.result === '0.5-0.5') { homeScore += 0.5; awayScore += 0.5 }
        })
        const done = m.games.length > 0 && m.games.every(g => g.result !== null)
        return { homeTeamId: m.homeTeamId, awayTeamId: m.awayTeamId, homeScore, awayScore, done }
    }))

    // ── Empty state ─────────────────────────────────────────────────────────────
    if (rounds.length === 0) {
        return (
            <div style={{
                textAlign: 'center', padding: '80px 24px',
                background: 'var(--c-surface)',
                border: '2px dashed rgba(59,130,246,0.2)', borderRadius: '16px',
            }}>
                <div style={{
                    width: '64px', height: '64px', borderRadius: '16px',
                    background: 'linear-gradient(135deg, #3B82F6, #1D4ED8)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    margin: '0 auto 20px',
                    boxShadow: '0 8px 32px rgba(59,130,246,0.3)',
                }}>
                    <RefreshCw size={28} color="white" />
                </div>
                <h3 style={{ fontFamily: 'var(--font-head)', fontSize: '20px', fontWeight: '800', color: 'var(--c-text1)', marginBottom: '8px' }}>
                    {t.v3.common.noRoundsYetTitle}
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--c-text3)', marginBottom: '24px', maxWidth: '360px', margin: '0 auto 24px' }}>
                    {teams.length} {t.v3.standings.team}
                </p>
                <button onClick={() => generateRounds()} style={{
                    padding: '12px 28px', borderRadius: '10px',
                    background: 'linear-gradient(135deg, #3B82F6, #1D4ED8)',
                    border: 'none', color: 'white',
                    fontFamily: 'var(--font-head)', fontSize: '14px', fontWeight: '700',
                    cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px',
                    boxShadow: '0 4px 20px rgba(59,130,246,0.4)',
                }}>
                    <RefreshCw size={16} /> {t.v3.common.generateSchedule}
                </button>
            </div>
        )
    }

    return (
        <div>
            {/* ── Header ──────────────────────────────────────────────────────────── */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                        width: '32px', height: '32px', borderRadius: '8px',
                        background: 'linear-gradient(135deg, #3B82F6, #1D4ED8)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxShadow: '0 4px 12px rgba(59,130,246,0.3)',
                    }}>
                        <RefreshCw size={16} color="white" />
                    </div>
                    <div>
                        <h2 style={{ fontFamily: 'var(--font-head)', fontSize: '16px', fontWeight: '800', color: 'var(--c-text1)', margin: 0 }}>
                            {t.v3.common.roundRobinTitle}
                        </h2>
                        <div style={{ fontSize: '11px', color: 'var(--c-text3)', marginTop: '1px' }}>
                            {completedMatches} / {totalMatches} {t.v3.common.matchesComplete}
                        </div>
                    </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                        onClick={() => setShowGrid(s => !s)}
                        style={{
                            padding: '7px 12px', borderRadius: '8px',
                            background: showGrid ? 'var(--c-purple-l)' : 'var(--c-surface2)',
                            border: '1px solid var(--c-border)',
                            color: showGrid ? '#3B82F6' : 'var(--c-text2)',
                            fontSize: '12px', fontWeight: '600', cursor: 'pointer',
                        }}
                    >
                        ⊞ {t.v3.common.matrix}
                    </button>
                    <button onClick={() => { if (confirm('Clear all rounds?')) { clearRounds(); setCurrentRound(0) } }}
                        style={{
                            padding: '7px 12px', borderRadius: '8px',
                            background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
                            color: 'var(--c-red)', fontSize: '12px', fontWeight: '600', cursor: 'pointer',
                            display: 'flex', alignItems: 'center', gap: '5px',
                        }}>
                        <Trash2 size={12} /> Clear
                    </button>
                </div>
            </div>

            {/* ── Progress Bar ────────────────────────────────────────────────────── */}
            <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontSize: '10px', color: 'var(--c-text3)' }}>Tournament progress</span>
                    <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: 'var(--c-text2)', fontWeight: '700' }}>
                        {progressPct.toFixed(0)}%
                    </span>
                </div>
                <div style={{ height: '4px', background: 'rgba(255,255,255,0.06)', borderRadius: '2px', overflow: 'hidden' }}>
                    <motion.div
                        animate={{ width: `${progressPct}%` }}
                        transition={{ duration: 0.5 }}
                        style={{ height: '100%', background: 'linear-gradient(90deg, #3B82F6, #1D4ED8)', borderRadius: '2px' }}
                    />
                </div>
            </div>

            {/* ── Crosshatch Grid (toggle) ────────────────────────────────────────── */}
            <AnimatePresence>
                {showGrid && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        style={{
                            overflow: 'hidden', marginBottom: '16px',
                            background: 'var(--c-surface)',
                            border: '1px solid var(--c-border)',
                            borderRadius: '12px', padding: '16px',
                        }}
                    >
                        <div style={{
                            fontSize: '11px', fontWeight: '700', color: 'var(--c-text3)',
                            textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '12px',
                        }}>
                            Results Matrix (row = Home team)
                        </div>
                        <CrosshatchGrid teams={teams} rounds={crosshatchData} />
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ── Round Tab Strip ─────────────────────────────────────────────────── */}
            <div style={{
                display: 'flex', gap: '6px', flexWrap: 'wrap',
                padding: '10px 12px',
                background: 'var(--c-surface)',
                border: '1px solid var(--c-border)',
                borderRadius: '10px',
                marginBottom: '12px',
            }}>
                <span style={{ fontSize: '10px', fontWeight: '700', color: 'var(--c-text3)', alignSelf: 'center', marginRight: '6px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Rounds
                </span>
                {rounds.map((round, i) => {
                    const isActive = i === currentRoundIndex
                    const isLive = activeTournament.liveRoundIndex === i
                    const realMatches = round.matches.filter(m => m.awayTeamId && m.awayTeamId !== '_pending')
                    const isComplete = realMatches.length > 0 && realMatches.every(m => m.games.length > 0 && m.games.every(g => g.result !== null))
                    return (
                        <button
                            key={round.id}
                            onClick={() => setCurrentRound(i)}
                            onDoubleClick={() => useWorkspaceStore.getState().setLiveRound(i)}
                            title={isLive ? '📡 Live — double-click to change' : 'Double-click to set as live'}
                            style={{
                                padding: '6px 14px', borderRadius: '20px',
                                background: isActive ? 'rgba(59,130,246,0.2)' : 'rgba(255,255,255,0.04)',
                                border: isActive ? '1px solid rgba(59,130,246,0.4)' : '1px solid var(--c-border)',
                                color: isActive ? '#60A5FA' : 'var(--c-text3)',
                                fontSize: '12px', fontWeight: '700',
                                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px',
                                transition: 'all 0.15s',
                                boxShadow: isActive ? '0 0 10px rgba(59,130,246,0.2)' : 'none',
                            }}
                        >
                            {isComplete && !isActive && <CheckCircle size={10} color="var(--c-green)" />}
                            {isLive && <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'var(--c-red)', display: 'inline-block', animation: 'pulse-dot 1.2s infinite' }} />}
                            {i + 1}
                        </button>
                    )
                })}
                <span style={{
                    marginLeft: 'auto', fontSize: '10px', fontWeight: '700',
                    color: 'var(--c-red)', padding: '4px 10px',
                    background: 'rgba(239,68,68,0.1)', borderRadius: '20px',
                    display: 'flex', alignItems: 'center', gap: '4px', alignSelf: 'center',
                }}>
                    <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'var(--c-red)', display: 'inline-block', animation: 'pulse-dot 1.2s infinite' }} />
                    📡 Live: {(activeTournament.liveRoundIndex ?? 0) + 1}
                </span>
            </div>

            {/* ── Round Overview ─────────────────────────────────────────────────── */}
            {currentRound && (
                <>
                    <div style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        padding: '10px 14px',
                        background: 'var(--c-surface)',
                        border: '1px solid var(--c-border)',
                        borderRadius: '10px', marginBottom: '12px',
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span style={{
                                fontFamily: 'var(--font-head)', fontSize: '13px', fontWeight: '700', color: 'var(--c-text1)',
                            }}>
                                Round {currentRoundIndex + 1}
                                {currentRound.isLocked && <span style={{ marginLeft: '6px', fontSize: '11px', color: 'var(--c-text3)' }}>🔒</span>}
                            </span>
                            <span style={{ fontSize: '11px', color: 'var(--c-text3)' }}>
                                {currentRound.matches.length} matches
                            </span>
                        </div>
                        {currentRound.isLocked ? (
                            <button onClick={() => unlockRound(currentRound.id)} style={{
                                padding: '6px 12px', borderRadius: '7px',
                                background: 'rgba(255,255,255,0.05)', border: '1px solid var(--c-border)',
                                color: 'var(--c-text3)', fontSize: '11px', fontWeight: '600', cursor: 'pointer',
                                display: 'flex', alignItems: 'center', gap: '5px',
                            }}>
                                🔓 Unlock
                            </button>
                        ) : (
                            <button onClick={() => lockRound(currentRound.id)} style={{
                                padding: '6px 12px', borderRadius: '7px',
                                background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
                                color: 'var(--c-red)', fontSize: '11px', fontWeight: '600', cursor: 'pointer',
                                display: 'flex', alignItems: 'center', gap: '5px',
                            }}>
                                🔒 Lock Round
                            </button>
                        )}
                    </div>

                    {/* ── Match Grid ──────────────────────────────────────────────────── */}
                    <div className="rounds-grid" style={{
                        marginBottom: '16px',
                    }}>
                        {currentRound.matches.map((match, mi) => (
                            <MatchCard
                                key={match.id}
                                match={match}
                                matchIndex={mi}
                                teams={teams}
                                players={players}
                                isLocked={currentRound.isLocked}
                                onResultChange={handleResultChange}
                                roundId={currentRound.id}
                                onLockRound={lockRound}
                                onUnlockRound={unlockRound}
                                blackHandicapEnabled={activeTournament.blackHandicapEnabled}
                                blackHandicapValue={activeTournament.blackHandicapValue}
                            />
                        ))}
                    </div>

                    {/* ── Color Balance Summary ────────────────────────────────────────── */}
                    <div style={{
                        padding: '12px 14px',
                        background: 'var(--c-surface)',
                        border: '1px solid var(--c-border)',
                        borderRadius: '10px',
                    }}>
                        <div style={{
                            fontSize: '10px', fontWeight: '700', color: 'var(--c-text3)',
                            textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '10px',
                        }}>
                            Color Balance (all rounds)
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                            {colorBalance.map(({ team, whites, blacks }) => (
                                <div key={team.id} style={{
                                    display: 'flex', alignItems: 'center', gap: '8px',
                                    padding: '6px 12px', borderRadius: '8px',
                                    background: 'rgba(255,255,255,0.03)', border: '1px solid var(--c-border)',
                                }}>
                                    <span style={{ fontFamily: 'var(--font-head)', fontSize: '11px', fontWeight: '700', color: 'var(--c-text2)' }}>
                                        {team.code}
                                    </span>
                                    <span style={{
                                        fontSize: '10px', padding: '2px 7px', borderRadius: '20px',
                                        background: 'rgba(255,255,255,0.08)', color: 'var(--c-text1)',
                                        display: 'flex', alignItems: 'center', gap: '4px',
                                    }}>
                                        ♔ {whites}×W
                                    </span>
                                    <span style={{
                                        fontSize: '10px', padding: '2px 7px', borderRadius: '20px',
                                        background: 'rgba(0,0,0,0.3)', color: 'var(--c-text2)',
                                        display: 'flex', alignItems: 'center', gap: '4px',
                                    }}>
                                        ♚ {blacks}×B
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </>
            )}
        </div>
    )
}
