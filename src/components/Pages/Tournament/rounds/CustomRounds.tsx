import { PenTool, Trash2, CheckCircle } from 'lucide-react'
import { motion } from 'framer-motion'
import { useState } from 'react'
import { getCurrentTranslations } from '../../../../i18n'
import { useWorkspaceStore } from '../../../../stores/workspaceStore'
import type { GameResult } from '../../../../types'
import MatchCard from './MatchCard'

export default function CustomRounds() {
    const t = getCurrentTranslations()
    void t

    const activeTournament = useWorkspaceStore(s => s.getActiveTournament())
    const getWorkspaceTeams = useWorkspaceStore(s => s.getWorkspaceTeams)
    const getWorkspacePlayers = useWorkspaceStore(s => s.getWorkspacePlayers)
    const generateRounds = useWorkspaceStore(s => s.generateRounds)
    const clearRounds = useWorkspaceStore(s => s.clearRounds)
    const enterResult = useWorkspaceStore(s => s.enterResult)
    const lockRound = useWorkspaceStore(s => s.lockRound)
    const unlockRound = useWorkspaceStore(s => s.unlockRound)
    const setCurrentRound = useWorkspaceStore(s => s.setCurrentRound)

    const [currentIdx, setCurrentIdx] = useState(0)

    if (!activeTournament) return null

    const teams = getWorkspaceTeams(activeTournament.id)
    const players = getWorkspacePlayers(activeTournament.id)
    const rounds = activeTournament.rounds
    void (activeTournament.currentRoundIndex ?? 0) // sync on mount only
    const activeIdx = Math.min(currentIdx, Math.max(0, rounds.length - 1))
    const currentRound = rounds[activeIdx]

    const handleResultChange = (gameId: string, result: GameResult, current: GameResult | null) => {
        enterResult(gameId, current === result ? null : result)
    }

    const handleClear = () => {
        if (confirm('Clear all rounds? This cannot be undone.')) {
            clearRounds()
            setCurrentRound(0)
            setCurrentIdx(0)
        }
    }

    // Empty state
    if (rounds.length === 0) {
        return (
            <div style={{
                textAlign: 'center', padding: '80px 24px',
                background: 'var(--c-surface)',
                border: '2px dashed rgba(245,158,11,0.2)',
                borderRadius: '16px',
            }}>
                <div style={{
                    width: '64px', height: '64px', borderRadius: '16px',
                    background: 'linear-gradient(135deg, #F59E0B, #D97706)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    margin: '0 auto 20px',
                    boxShadow: '0 8px 32px rgba(245,158,11,0.3)',
                }}>
                    <PenTool size={28} color="white" />
                </div>
                <h3 style={{
                    fontFamily: 'var(--font-head)', fontSize: '20px', fontWeight: '800',
                    color: 'var(--c-text1)', marginBottom: '8px',
                }}>No Rounds Created</h3>
                <p style={{ fontSize: '13px', color: 'var(--c-text3)', marginBottom: '24px', maxWidth: '360px', margin: '0 auto 24px' }}>
                    Generate rounds from your custom configuration, or add teams and try again.
                </p>
                <button onClick={() => generateRounds()} style={{
                    padding: '12px 28px', borderRadius: '10px',
                    background: 'linear-gradient(135deg, #F59E0B, #D97706)',
                    border: 'none', color: 'white',
                    fontFamily: 'var(--font-head)', fontSize: '14px', fontWeight: '700',
                    cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '8px',
                    boxShadow: '0 4px 20px rgba(245,158,11,0.4)',
                }}>
                    <PenTool size={16} /> Generate Rounds
                </button>
            </div>
        )
    }

    return (
        <div>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                        width: '32px', height: '32px', borderRadius: '8px',
                        background: 'linear-gradient(135deg, #F59E0B, #D97706)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxShadow: '0 4px 12px rgba(245,158,11,0.3)',
                    }}>
                        <PenTool size={16} color="white" />
                    </div>
                    <div>
                        <h2 style={{ fontFamily: 'var(--font-head)', fontSize: '16px', fontWeight: '800', color: 'var(--c-text1)', margin: 0 }}>
                            Custom Format
                        </h2>
                        <div style={{ fontSize: '11px', color: 'var(--c-text3)', marginTop: '1px' }}>
                            {rounds.length} rounds · manually defined pairings
                        </div>
                    </div>
                </div>
                <button onClick={handleClear} style={{
                    padding: '7px 12px', borderRadius: '8px',
                    background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
                    color: 'var(--c-red)', fontSize: '12px', fontWeight: '600', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: '5px',
                }}>
                    <Trash2 size={12} /> Clear
                </button>
            </div>

            {/* Round tab strip */}
            <div style={{
                display: 'flex', gap: '6px', flexWrap: 'wrap',
                padding: '10px 12px',
                background: 'var(--c-surface)',
                border: '1px solid var(--c-border)',
                borderRadius: '10px', marginBottom: '12px',
            }}>
                <span style={{
                    fontSize: '10px', fontWeight: '700', color: 'var(--c-text3)',
                    alignSelf: 'center', marginRight: '4px',
                    textTransform: 'uppercase', letterSpacing: '0.06em',
                }}>Rounds</span>
                {rounds.map((round, i) => {
                    const isActive = i === activeIdx
                    const isLive = activeTournament.liveRoundIndex === i
                    const realM = round.matches.filter(m => m.awayTeamId && m.awayTeamId !== '_pending')
                    const isComplete = realM.length > 0 && realM.every(m => m.games.length > 0 && m.games.every(g => g.result !== null))
                    return (
                        <button
                            key={round.id}
                            onClick={() => { setCurrentIdx(i); setCurrentRound(i) }}
                            onDoubleClick={() => useWorkspaceStore.getState().setLiveRound(i)}
                            style={{
                                padding: '6px 14px', borderRadius: '20px',
                                background: isActive ? 'rgba(245,158,11,0.2)' : 'rgba(255,255,255,0.04)',
                                border: isActive ? '1px solid rgba(245,158,11,0.4)' : '1px solid var(--c-border)',
                                color: isActive ? '#F59E0B' : 'var(--c-text3)',
                                fontSize: '12px', fontWeight: '700',
                                cursor: 'pointer',
                                display: 'flex', alignItems: 'center', gap: '5px',
                            }}
                        >
                            {isComplete && !isActive && <CheckCircle size={10} color="var(--c-green)" />}
                            {isLive && <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'var(--c-red)', display: 'inline-block' }} />}
                            {i + 1}
                        </button>
                    )
                })}
                <span style={{
                    marginLeft: 'auto', fontSize: '10px', fontWeight: '700',
                    color: 'var(--c-gold)', padding: '4px 10px',
                    background: 'rgba(245,158,11,0.08)', borderRadius: '20px',
                    alignSelf: 'center',
                }}>📡 Live: {(activeTournament.liveRoundIndex ?? 0) + 1}</span>
            </div>

            {/* Round info bar */}
            {currentRound && (
                <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 14px',
                    background: 'var(--c-surface)', border: '1px solid var(--c-border)',
                    borderRadius: '10px', marginBottom: '12px',
                }}>
                    <span style={{ fontFamily: 'var(--font-head)', fontSize: '13px', fontWeight: '700', color: 'var(--c-text1)' }}>
                        Round {activeIdx + 1} {currentRound.isLocked && '🔒'}
                    </span>
                    {currentRound.isLocked ? (
                        <button onClick={() => unlockRound(currentRound.id)} style={{
                            padding: '6px 12px', borderRadius: '7px',
                            background: 'rgba(255,255,255,0.05)', border: '1px solid var(--c-border)',
                            color: 'var(--c-text3)', fontSize: '11px', fontWeight: '600', cursor: 'pointer',
                        }}>🔓 Unlock</button>
                    ) : (
                        <button onClick={() => lockRound(currentRound.id)} style={{
                            padding: '6px 12px', borderRadius: '7px',
                            background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
                            color: 'var(--c-red)', fontSize: '11px', fontWeight: '600', cursor: 'pointer',
                        }}>🔒 Lock Round</button>
                    )}
                </div>
            )}

            {/* Matches */}
            {currentRound && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {currentRound.matches.map((match, mi) => (
                        <motion.div key={match.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: mi * 0.04 }}>
                            <MatchCard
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
                        </motion.div>
                    ))}
                </div>
            )}
        </div>
    )
}
