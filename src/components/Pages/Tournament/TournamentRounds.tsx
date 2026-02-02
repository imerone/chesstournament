import { RefreshCw, Lock, Unlock, Trash2 } from 'lucide-react'
import { getCurrentTranslations } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { GameResult } from '../../../types'

export default function TournamentRounds() {
    const t = getCurrentTranslations()
    const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())
    const getWorkspaceTeams = useWorkspaceStore((state) => state.getWorkspaceTeams)
    const getWorkspacePlayers = useWorkspaceStore((state) => state.getWorkspacePlayers)
    const generateRounds = useWorkspaceStore((state) => state.generateRounds)
    const clearRounds = useWorkspaceStore((state) => state.clearRounds)
    const enterResult = useWorkspaceStore((state) => state.enterResult)
    const lockRound = useWorkspaceStore((state) => state.lockRound)
    const unlockRound = useWorkspaceStore((state) => state.unlockRound)

    const setCurrentRound = useWorkspaceStore((state) => state.setCurrentRound)
    const currentRoundIndex = activeTournament?.currentRoundIndex || 0

    if (!activeTournament) {
        return (
            <div className="empty-state">
                <h3>No Active Tournament</h3>
                <p>Please select a tournament first.</p>
            </div>
        )
    }

    const teams = getWorkspaceTeams(activeTournament.id)
    const players = getWorkspacePlayers(activeTournament.id)
    const rounds = activeTournament.rounds
    const currentRound = rounds[currentRoundIndex]

    const handleResultChange = (gameId: string, result: GameResult) => {
        enterResult(gameId, result)
    }

    const handleClearRounds = () => {
        if (confirm('Clear all rounds? This cannot be undone.')) {
            clearRounds()
            setCurrentRound(0)
        }
    }

    return (
        <div className="animate-fade-in">
            {/* Header */}
            <div className="flex justify-between items-center mb-md">
                <div>
                    <h2 className="text-lg font-bold text-primary">{t.nav.rounds}</h2>
                    <p className="text-xs text-tertiary">Manage pairings and results</p>
                </div>
                <div className="flex gap-xs">
                    {rounds.length === 0 ? (
                        <button className="btn btn-primary btn-sm" onClick={() => generateRounds()}>
                            <RefreshCw size={14} />
                            Generate
                        </button>
                    ) : (
                        <button className="btn btn-danger btn-sm" onClick={handleClearRounds}>
                            <Trash2 size={14} />
                            Clear All
                        </button>
                    )}
                </div>
            </div>

            {rounds.length === 0 ? (
                <div className="card text-center p-lg">
                    <RefreshCw size={40} className="mx-auto mb-md text-tertiary" />
                    <p className="text-secondary mb-md text-sm">No rounds generated</p>
                    <button className="btn btn-primary btn-sm" onClick={() => generateRounds()}>
                        Generate Rounds
                    </button>
                </div>
            ) : (
                <>
                    {/* Live Round Selector */}
                    <div style={{
                        display: 'flex',
                        gap: '8px',
                        padding: '12px',
                        background: 'var(--bg-elevated)',
                        borderRadius: '8px',
                        border: '1px solid var(--border-light)',
                        marginBottom: '12px',
                        flexWrap: 'wrap',
                        alignItems: 'center'
                    }}>
                        <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-secondary)', marginRight: '8px' }}>
                            Broadcast Round:
                        </span>
                        {rounds.map((round, index) => (
                            <button
                                key={round.id}
                                className={`btn btn-sm ${currentRoundIndex === index ? 'btn-primary' : 'btn-ghost'} `}
                                onClick={() => setCurrentRound(index)}
                                onDoubleClick={() => {
                                    useWorkspaceStore.getState().setLiveRound(index)
                                }}
                                style={{
                                    padding: '6px 12px',
                                    fontSize: '13px',
                                    fontWeight: '600',
                                    borderBottom: activeTournament.liveRoundIndex === index ? '3px solid var(--color-primary)' : 'none',
                                    paddingBottom: activeTournament.liveRoundIndex === index ? '3px' : '6px'
                                }}
                                title={activeTournament.liveRoundIndex === index ? 'Live Round (double-click to change)' : 'Double-click to set as live round'}
                            >
                                {index + 1}
                            </button>
                        ))}
                        <span style={{
                            marginLeft: '16px',
                            fontSize: '13px',
                            fontWeight: '700',
                            color: 'var(--color-primary)',
                            padding: '6px 12px',
                            background: 'var(--color-primary-light)',
                            borderRadius: '6px'
                        }}>
                            Live: {(activeTournament.liveRoundIndex ?? 0) + 1}
                        </span>
                    </div>

                    {/* Lock/Unlock Button */}
                    {currentRound && (
                        <div className="flex justify-end mb-sm">
                            {currentRound.isLocked ? (
                                <button
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => unlockRound(currentRound.id)}
                                    style={{ padding: '4px 10px', fontSize: '12px' }}
                                >
                                    <Unlock size={14} />
                                    Unlock
                                </button>
                            ) : (
                                <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => lockRound(currentRound.id)}
                                    style={{ padding: '4px 10px', fontSize: '12px' }}
                                >
                                    <Lock size={14} />
                                    Lock
                                </button>
                            )}
                        </div>
                    )}

                    {/* Matches */}
                    {currentRound && (
                        <div className="space-y-md">
                            {currentRound.matches.map((match, matchIndex) => {
                                const homeTeam = teams.find(t => t.id === match.homeTeamId)
                                const awayTeam = match.awayTeamId ? teams.find(t => t.id === match.awayTeamId) : null

                                if (!homeTeam) return null

                                // BYE
                                if (!awayTeam) {
                                    return (
                                        <div key={matchIndex} className="card" style={{ padding: '8px 12px', opacity: 0.5 }}>
                                            <span className="font-semibold text-sm">{homeTeam.code}</span>
                                            <span className="text-tertiary ml-sm text-xs">— BYE</span>
                                        </div>
                                    )
                                }

                                // Calculate match score
                                let homeScore = 0
                                let awayScore = 0
                                match.games.forEach(game => {
                                    if (game.result === '1-0') {
                                        const whitePlayer = players.find(p => p.id === game.whitePlayerId)
                                        if (whitePlayer?.teamId === match.homeTeamId) homeScore += 1
                                        else awayScore += 1
                                    } else if (game.result === '0-1') {
                                        const whitePlayer = players.find(p => p.id === game.whitePlayerId)
                                        if (whitePlayer?.teamId === match.homeTeamId) awayScore += 1
                                        else homeScore += 1
                                    } else if (game.result === '0.5-0.5') {
                                        homeScore += 0.5
                                        awayScore += 0.5
                                    }
                                })

                                return (
                                    <div key={matchIndex} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                                        {/* Match Header */}
                                        <div style={{
                                            padding: '10px 14px',
                                            background: 'linear-gradient(135deg, var(--color-primary-light), var(--color-primary))',
                                            color: 'white',
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center'
                                        }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                <span style={{ fontWeight: '700', fontSize: '14px', color: 'var(--text-primary)' }}>{homeTeam.code}</span>
                                                <span style={{ opacity: 0.8, fontSize: '11px', color: 'var(--text-primary)' }}>{homeTeam.name}</span>
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '18px', fontWeight: '800', color: 'var(--text-primary)' }}>
                                                <span>{homeScore}</span>
                                                <span style={{ opacity: 0.6, fontSize: '14px' }}>-</span>
                                                <span>{awayScore}</span>
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', textAlign: 'right' }}>
                                                <span style={{ opacity: 0.8, fontSize: '11px', color: 'var(--text-primary)' }}>{awayTeam.name}</span>
                                                <span style={{ fontWeight: '700', fontSize: '14px', color: 'var(--text-primary)' }}>{awayTeam.code}</span>
                                            </div>
                                        </div>

                                        {/* Games */}
                                        <div style={{ padding: '8px' }}>
                                            {match.games.map((game, gameIndex) => {
                                                const whitePlayer = players.find(p => p.id === game.whitePlayerId)
                                                const blackPlayer = players.find(p => p.id === game.blackPlayerId)
                                                const whiteTeam = whitePlayer ? teams.find(t => t.id === whitePlayer.teamId) : null
                                                const blackTeam = blackPlayer ? teams.find(t => t.id === blackPlayer.teamId) : null

                                                return (
                                                    <div key={game.id} style={{
                                                        display: 'grid',
                                                        gridTemplateColumns: '40px 1fr auto 1fr',
                                                        gap: '10px',
                                                        alignItems: 'center',
                                                        padding: '10px',
                                                        borderBottom: gameIndex < match.games.length - 1 ? '1px solid var(--border-light)' : 'none'
                                                    }}>
                                                        {/* Desk Number */}
                                                        <div style={{
                                                            width: '32px',
                                                            height: '32px',
                                                            borderRadius: '6px',
                                                            background: 'var(--bg-elevated)',
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            fontWeight: '700',
                                                            fontSize: '12px',
                                                            color: 'var(--text-secondary)'
                                                        }}>
                                                            {game.deskNumber}
                                                        </div>

                                                        {/* White Player */}
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                            <div style={{
                                                                width: '16px',
                                                                height: '16px',
                                                                borderRadius: '50%',
                                                                background: '#FFFFFF',
                                                                border: '2px solid #333',
                                                                flexShrink: 0
                                                            }} />
                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                                <span style={{ fontSize: '13px', fontWeight: '500', color: 'var(--text-primary)', lineHeight: '1.2' }}>{whitePlayer?.name || '—'}</span>
                                                                <span style={{ fontSize: '10px', fontWeight: '700', color: 'var(--color-primary)', lineHeight: '1' }}>{whiteTeam?.code}</span>
                                                            </div>
                                                        </div>

                                                        {/* Result Buttons */}
                                                        <div style={{ display: 'flex', gap: '8px' }}>
                                                            <button
                                                                className={`btn ${game.result === '1-0' ? 'btn-danger' : 'btn-ghost'}`}
                                                                onClick={() => handleResultChange(game.id, '1-0')}
                                                                disabled={currentRound.isLocked}
                                                                style={{
                                                                    padding: '8px 16px',
                                                                    fontSize: '13px',
                                                                    fontWeight: '700',
                                                                    minWidth: '60px',
                                                                    backgroundColor: game.result === '1-0' ? '#DC2626' : 'transparent',
                                                                    color: game.result === '1-0' ? 'white' : 'var(--text-secondary)',
                                                                    border: game.result === '1-0' ? 'none' : '1px solid var(--border-color)'
                                                                }}
                                                            >
                                                                1-0
                                                            </button>
                                                            <button
                                                                className={`btn ${game.result === '0.5-0.5' ? 'btn-danger' : 'btn-ghost'}`}
                                                                onClick={() => handleResultChange(game.id, '0.5-0.5')}
                                                                disabled={currentRound.isLocked}
                                                                style={{
                                                                    padding: '8px 16px',
                                                                    fontSize: '13px',
                                                                    fontWeight: '700',
                                                                    minWidth: '60px',
                                                                    backgroundColor: game.result === '0.5-0.5' ? '#DC2626' : 'transparent',
                                                                    color: game.result === '0.5-0.5' ? 'white' : 'var(--text-secondary)',
                                                                    border: game.result === '0.5-0.5' ? 'none' : '1px solid var(--border-color)'
                                                                }}
                                                            >
                                                                ½-½
                                                            </button>
                                                            <button
                                                                className={`btn ${game.result === '0-1' ? 'btn-danger' : 'btn-ghost'}`}
                                                                onClick={() => handleResultChange(game.id, '0-1')}
                                                                disabled={currentRound.isLocked}
                                                                style={{
                                                                    padding: '8px 16px',
                                                                    fontSize: '13px',
                                                                    fontWeight: '700',
                                                                    minWidth: '60px',
                                                                    backgroundColor: game.result === '0-1' ? '#DC2626' : 'transparent',
                                                                    color: game.result === '0-1' ? 'white' : 'var(--text-secondary)',
                                                                    border: game.result === '0-1' ? 'none' : '1px solid var(--border-color)'
                                                                }}
                                                            >
                                                                0-1
                                                            </button>
                                                        </div>

                                                        {/* Black Player */}
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'flex-end' }}>
                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', alignItems: 'flex-end' }}>
                                                                <span style={{ fontSize: '13px', fontWeight: '500', color: 'var(--text-primary)', lineHeight: '1.2' }}>{blackPlayer?.name || '—'}</span>
                                                                <span style={{ fontSize: '10px', fontWeight: '700', color: 'var(--color-primary)', lineHeight: '1' }}>{blackTeam?.code}</span>
                                                            </div>
                                                            <div style={{
                                                                width: '16px',
                                                                height: '16px',
                                                                borderRadius: '50%',
                                                                background: '#000000',
                                                                border: '2px solid #000',
                                                                flexShrink: 0
                                                            }} />
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </>
            )}
        </div>
    )
}
