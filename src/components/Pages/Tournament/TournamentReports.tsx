import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Loader, CheckCircle2, AlertCircle, ChevronDown, ChevronUp, Trophy, FileSpreadsheet } from 'lucide-react'
import { getCurrentTranslations } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import { generateTournamentProtocols, generateRoundSheet, savePDF } from '../../../lib/pdf'
import { FullReportGenerator } from '../../../lib/fullReport'
import { BoardResultsReportGenerator } from '../../../lib/boardReport'

export default function TournamentReports() {
  const t = getCurrentTranslations()
  const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())
  const getWorkspaceTeams = useWorkspaceStore((state) => state.getWorkspaceTeams)
  const getWorkspacePlayers = useWorkspaceStore((state) => state.getWorkspacePlayers)
  const setCurrentRound = useWorkspaceStore((state) => state.setCurrentRound)
  const navigate = useNavigate()

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [generating, setGenerating] = useState(false)
  const [selectedRoundForSheet, setSelectedRoundForSheet] = useState<number>(0)
  const [completionStatus, setCompletionStatus] = useState<{
    isComplete: boolean;
    rounds: {
      number: number;
      isComplete: boolean;
      matchesCount: number;
      completedMatches: number;
      pendingMatches: { teams: string }[];
    }[];
  } | null>(null)
  const [expandStatus, setExpandStatus] = useState(false)

  const handleNavigateToRound = (roundNumber: number) => {
    setCurrentRound(roundNumber - 1)
    navigate('/tournament/rounds')
  }

  const handleGenerateFullReport = async () => {
    if (!activeTournament) return

    setGenerating(true)
    try {
      const teams = getWorkspaceTeams(activeTournament.id)
      const players = getWorkspacePlayers(activeTournament.id)
      // Use new Generator
      const generator = new FullReportGenerator()
      const doc = await generator.generate(activeTournament, teams, players, activeTournament.rounds)
      const filename = `tournament-report-${activeTournament.name}-${new Date().toISOString().split('T')[0]}.pdf`
      const success = await savePDF(doc, filename)

      if (success) {
        setMessage({ type: 'success', text: t.reports.fullReportCreated })
      } else {
        setMessage({ type: 'error', text: t.reports.saveError })
      }
    } catch (error) {
      console.error('Error generating PDF:', error)
      setMessage({ type: 'error', text: t.reports.genError })
    } finally {
      setGenerating(false)
      setTimeout(() => setMessage(null), 3000)
    }
  }

  const handleGenerateBoardReport = async () => {
    if (!activeTournament) return

    setGenerating(true)
    try {
      const teams = getWorkspaceTeams(activeTournament.id)
      const players = getWorkspacePlayers(activeTournament.id)

      const generator = new BoardResultsReportGenerator()
      const doc = await generator.generate(activeTournament, teams, players, activeTournament.rounds)
      const filename = `board-results-${activeTournament.name}-${new Date().toISOString().split('T')[0]}.pdf`
      const success = await savePDF(doc, filename)

      if (success) {
        setMessage({ type: 'success', text: t.reports.fullReportCreated })
      } else {
        setMessage({ type: 'error', text: t.reports.saveError })
      }
    } catch (error) {
      console.error('Error generating PDF:', error)
      setMessage({ type: 'error', text: t.reports.genError })
    } finally {
      setGenerating(false)
      setTimeout(() => setMessage(null), 3000)
    }
  }

  const handleCheckCompletion = () => {
    if (!activeTournament) return

    const teams = getWorkspaceTeams(activeTournament.id)
    const reportRounds = activeTournament.rounds.map(round => {
      const matchStatuses = round.matches.map(match => {
        if (match.awayTeamId === null) return { isComplete: true } // Bye is always complete

        const isMatchComplete = match.games.length > 0 && match.games.every(g => g.result !== null)
        return {
          isComplete: isMatchComplete,
          homeTeam: teams.find(t => t.id === match.homeTeamId)?.name || 'Unknown',
          awayTeam: teams.find(t => t.id === match.awayTeamId)?.name || 'Unknown'
        }
      })

      const completedCount = matchStatuses.filter(m => m.isComplete).length
      return {
        number: round.roundNumber,
        isComplete: completedCount === round.matches.length,
        matchesCount: round.matches.length,
        completedMatches: completedCount,
        pendingMatches: matchStatuses
          .filter(m => !m.isComplete)
          .map(m => ({ teams: `${m.homeTeam} vs ${m.awayTeam}` }))
      }
    })

    const isAllComplete = reportRounds.every(r => r.isComplete)
    setCompletionStatus({
      isComplete: isAllComplete,
      rounds: reportRounds
    })
    setExpandStatus(true)
  }

  const handleGenerateProtocols = async () => {
    if (!activeTournament) return

    setGenerating(true)
    try {
      const teams = getWorkspaceTeams(activeTournament.id)
      const players = getWorkspacePlayers(activeTournament.id)
      const doc = await generateTournamentProtocols(activeTournament, teams, players, activeTournament.rounds)
      const filename = `tournament-protocols-${new Date().toISOString().split('T')[0]}.pdf`
      const success = await savePDF(doc, filename)

      if (success) {
        setMessage({ type: 'success', text: t.reports.protocolsCreated })
      } else {
        setMessage({ type: 'error', text: t.reports.saveError })
      }
    } catch (error) {
      console.error('Error generating protocols:', error)
      setMessage({ type: 'error', text: t.reports.genError })
    } finally {
      setGenerating(false)
      setTimeout(() => setMessage(null), 3000)
    }
  }

  // Swiss-specific: Generate round sheet for selected round only
  const handleGenerateRoundSheet = async () => {
    if (!activeTournament || activeTournament.rounds.length === 0) return

    setGenerating(true)
    try {
      const teams = getWorkspaceTeams(activeTournament.id)
      const players = getWorkspacePlayers(activeTournament.id)
      const round = activeTournament.rounds[selectedRoundForSheet]
      if (!round) {
        setMessage({ type: 'error', text: 'Round not found' })
        return
      }
      const doc = await generateRoundSheet(activeTournament, teams, players, round)
      const filename = `round-sheet-${round.roundNumber}-${new Date().toISOString().split('T')[0]}.pdf`
      const success = await savePDF(doc, filename)

      if (success) {
        setMessage({ type: 'success', text: t.reports.protocolsCreated })
      } else {
        setMessage({ type: 'error', text: t.reports.saveError })
      }
    } catch (error) {
      console.error('Error generating round sheet:', error)
      setMessage({ type: 'error', text: t.reports.genError })
    } finally {
      setGenerating(false)
      setTimeout(() => setMessage(null), 3000)
    }
  }

  // Helper to check if tournament is Swiss format
  const isSwiss = activeTournament?.format === 'swiss'

  if (!activeTournament) {
    return (
      <div className="empty-state">
        <FileText size={64} />
        <h3>{t.tournament.noTournament}</h3>
        <p>{t.tournament.createFirst}</p>
      </div>
    )
  }



  return (
    <div className="animate-in fade-in duration-500">
      <div className="flex justify-between items-center mb-lg">
        <h2 className="m-0" style={{ fontSize: '24px', fontWeight: '800', letterSpacing: '-0.02em', color: 'var(--color-text-primary)' }}>
          {t.reports.title}
        </h2>
        <button
          className={`btn ${completionStatus?.isComplete ? 'btn-success' : 'btn-primary'} flex items-center gap-xs`}
          onClick={handleCheckCompletion}
          style={{ padding: '8px 16px', borderRadius: '8px' }}
        >
          {completionStatus?.isComplete ? <Trophy size={18} /> : <CheckCircle2 size={18} />}
          {t.reports.checkCompletion}
        </button>
      </div>

      {/* Completion Status Card */}
      {completionStatus && (
        <div className="card mb-lg animate-in slide-in-from-top-4 duration-300" style={{ borderLeft: `4px solid ${completionStatus.isComplete ? 'var(--color-success)' : 'var(--color-warning)'}`, padding: '20px' }}>
          <div className="flex justify-between items-start">
            <div className="flex items-center gap-md">
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                backgroundColor: completionStatus.isComplete ? 'rgba(34, 197, 94, 0.1)' : 'rgba(245, 158, 11, 0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: completionStatus.isComplete ? 'var(--color-success)' : 'var(--color-warning)'
              }}>
                {completionStatus.isComplete ? <CheckCircle2 size={24} /> : <AlertCircle size={24} />}
              </div>
              <div>
                <h4 className="m-0 text-lg font-bold" style={{ color: 'var(--color-text-primary)' }}>
                  {completionStatus.isComplete ? t.reports.readyForReport : t.reports.incompleteResults}
                </h4>
                <p className="m-0 mt-xs text-sm text-tertiary">
                  {completionStatus.isComplete
                    ? t.reports.allSettled
                    : t.reports.missingResults}
                </p>
              </div>
            </div>
            <button className="btn btn-icon btn-ghost" onClick={() => setExpandStatus(!expandStatus)}>
              {expandStatus ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </button>
          </div>

          {expandStatus && (
            <div className="mt-lg">
              <div className="grid gap-md">
                {completionStatus.rounds.map(round => (
                  <div
                    key={round.number}
                    className="p-md rounded-lg cursor-pointer transition-all hover:translate-x-1"
                    onClick={() => handleNavigateToRound(round.number)}
                    style={{
                      backgroundColor: 'var(--color-background-tertiary)',
                      border: '1px solid var(--color-border-light)',
                      position: 'relative'
                    }}
                  >
                    <div className="flex justify-between items-center mb-sm">
                      <div className="flex items-center gap-sm">
                        <span className="font-bold text-sm">{t.round.round} {round.number}</span>
                        <span className={`badge ${round.isComplete ? 'badge-success' : 'badge-warning'}`}>
                          {round.isComplete ? t.reports.completed : `${round.completedMatches}/${round.matchesCount} ${t.reports.matches}`}
                        </span>
                      </div>
                      {round.isComplete ? (
                        <CheckCircle2 size={16} className="text-success" />
                      ) : (
                        <AlertCircle size={16} className="text-warning" />
                      )}
                    </div>

                    {!round.isComplete && round.pendingMatches.length > 0 && (
                      <div className="mt-sm">
                        <p className="text-xs font-semibold text-tertiary mb-xs uppercase letter-spacing-wider">{t.reports.pendingMatches}:</p>
                        <div className="grid grid-cols-2 gap-sm">
                          {round.pendingMatches.map((m, idx) => (
                            <div key={idx} className="text-xs p-xs rounded bg-opacity-50" style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text-secondary)' }}>
                              • {m.teams}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Status Message */}
      {message && (
        <div
          className={`card mb-lg ${message.type === 'success' ? 'text-success' : 'text-error'
            }`}
          style={{
            backgroundColor: message.type === 'success' ? 'rgba(34, 197, 94, 0.05)' : 'rgba(239, 68, 68, 0.05)',
            borderLeft: `4px solid ${message.type === 'success' ? 'var(--color-success)' : 'var(--color-error)'}`,
            padding: '16px'
          }}
        >
          <div className="flex items-center gap-sm">
            {message.type === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
            <span className="font-medium">{message.text}</span>
          </div>
        </div>
      )}

      {/* PDF Reports */}
      <div className="card overflow-hidden" style={{ padding: 0 }}>
        <div style={{ padding: '24px', borderBottom: '1px solid var(--color-border-light)' }}>
          <h3 className="m-0 text-lg font-bold" style={{ color: 'var(--color-text-primary)' }}>{t.reports.pdfTitle}</h3>
          <p className="m-0 mt-xs text-sm text-tertiary">
            {t.reports.pdfDescription}
          </p>
        </div>

        <div style={{ padding: '24px', backgroundColor: 'var(--color-background-tertiary)' }}>
          <div className="flex gap-md">
            <button
              className="btn btn-primary flex-1 py-md"
              onClick={handleGenerateFullReport}
              disabled={generating || activeTournament.rounds.length === 0}
            >
              <div className="flex flex-col items-center gap-xs">
                {generating ? <Loader size={24} className="animate-spin" /> : <FileText size={24} />}
                <span className="font-bold">{t.reports.fullTournamentReport}</span>
              </div>
            </button>

            {/* Swiss: Round Sheet with round selector | Round Robin: Protocols */}
            {isSwiss ? (
              <div className="flex-1">
                <div className="flex gap-xs mb-xs">
                  <select
                    className="form-input"
                    value={selectedRoundForSheet}
                    onChange={(e) => setSelectedRoundForSheet(parseInt(e.target.value))}
                    style={{ flex: 1, fontSize: '12px', padding: '6px 8px' }}
                    disabled={activeTournament.rounds.length === 0}
                  >
                    {activeTournament.rounds.map((round, idx) => (
                      <option key={round.id} value={idx}>
                        {t.round.round} {round.roundNumber}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  className="btn btn-secondary py-md w-full"
                  onClick={handleGenerateRoundSheet}
                  disabled={generating || activeTournament.rounds.length === 0}
                >
                  <div className="flex flex-col items-center gap-xs">
                    {generating ? <Loader size={24} className="animate-spin" /> : <FileSpreadsheet size={24} />}
                    <span className="font-bold">{t.tournament.swissRoundSheet}</span>
                  </div>
                </button>
              </div>
            ) : (
              <button
                className="btn btn-secondary flex-1 py-md"
                onClick={handleGenerateProtocols}
                disabled={generating || activeTournament.rounds.length === 0}
              >
                <div className="flex flex-col items-center gap-xs">
                  {generating ? <Loader size={24} className="animate-spin" /> : <FileText size={24} />}
                  <span className="font-bold">{t.reports.protocols}</span>
                </div>
              </button>
            )}

            <button
              className="btn btn-primary flex-1 py-md"
              onClick={handleGenerateBoardReport}
              disabled={generating || activeTournament.rounds.length === 0}
              style={{ backgroundColor: 'var(--color-success)', borderColor: 'var(--color-success)' }}
            >
              <div className="flex flex-col items-center gap-xs">
                {generating ? <Loader size={24} className="animate-spin" /> : <Trophy size={24} />}
                <span className="font-bold">{t.reports.boardResultsReport}</span>
              </div>
            </button>
          </div>

          {activeTournament.rounds.length === 0 && (
            <div className="mt-md p-sm rounded border-dashed border-2 flex items-center justify-center gap-sm text-warning bg-warning bg-opacity-5">
              <AlertCircle size={16} />
              <span className="text-sm font-medium">Generate rounds first to create reports</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
