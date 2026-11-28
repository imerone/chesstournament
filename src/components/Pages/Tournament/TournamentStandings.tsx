import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Award,
  Calculator,
  Download,
  FileSpreadsheet,
  Search,
  Shuffle,
  Trophy,
  User,
  Users,
} from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { useTranslation } from '../../../i18n'
import {
  calculateIndividualTournamentStandings,
  splitCategoryStandings,
} from '../../../lib/individualStandings'
import { buildXlsx, serializeCsv } from '../../../lib/spreadsheet'
import {
  calculateDeskStandings,
  calculateIndividualStandings,
  calculateKnockoutStandings,
  calculateSwissTeamStandings,
  calculateTeamStandings,
} from '../../../lib/standings'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { IndividualStanding } from '../../../types'

type TeamTabType = 'teams' | 'players' | 'desks'
type IndividualCategoryTab = 'overall' | 'men' | 'women'

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export default function TournamentStandings() {
  const { t } = useTranslation()
  const { currentUser } = useAuth()
  const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())
  const globalParticipants = useWorkspaceStore((state) => state.globalParticipants)
  useWorkspaceStore((state) => state.globalTeams)
  useWorkspaceStore((state) => state.globalPlayers)
  const getWorkspaceTeams = useWorkspaceStore((state) => state.getWorkspaceTeams)
  const getWorkspacePlayers = useWorkspaceStore((state) => state.getWorkspacePlayers)
  const getWorkspaceParticipants = useWorkspaceStore((state) => state.getWorkspaceParticipants)
  const recordDrawingOfLots = useWorkspaceStore((state) => state.recordDrawingOfLots)

  const [teamTab, setTeamTab] = useState<TeamTabType>('teams')
  const [indTab, setIndTab] = useState<IndividualCategoryTab>('overall')
  const [search, setSearch] = useState('')
  const [inspectRow, setInspectRow] = useState<IndividualStanding | null>(null)
  const [lotsModalGroup, setLotsModalGroup] = useState<IndividualStanding[] | null>(null)
  const [lotsOrder, setLotsOrder] = useState<string[]>([])
  const [lotsNote, setLotsNote] = useState('')

  const actor = currentUser
    ? { userId: currentUser.id, userName: currentUser.name, userRole: currentUser.role }
    : undefined
  const isAuthorizedArbiter = currentUser?.role === 'admin' || currentUser?.role === 'arbiter'

  const participants = useMemo(
    () => (activeTournament ? getWorkspaceParticipants(activeTournament.id) : []),
    [activeTournament, getWorkspaceParticipants, globalParticipants]
  )

  const individualBundle = useMemo(() => {
    if (!activeTournament || activeTournament.tournamentType !== 'individual') return null
    const overall = calculateIndividualTournamentStandings(activeTournament, participants, 'all')
    return splitCategoryStandings(overall, activeTournament.regulations?.categories)
  }, [activeTournament, participants])

  if (!activeTournament) {
    return (
      <div className="empty-state">
        <Trophy size={48} className="text-tertiary mb-md" />
        <h3>{t.v3.liveHall.noActiveTournament}</h3>
        <p>{t.v3.liveHall.noActiveDesc}</p>
      </div>
    )
  }

  // =========================================================================
  // INDIVIDUAL TOURNAMENT STANDINGS
  // =========================================================================
  if (activeTournament.tournamentType === 'individual' && individualBundle) {
    const activeRows =
      indTab === 'men'
        ? individualBundle.men
        : indTab === 'women'
          ? individualBundle.women
          : individualBundle.overall

    const q = search.toLowerCase().trim()
    const filteredRows = activeRows.filter(
      (r) =>
        !q ||
        r.fullName.toLowerCase().includes(q) ||
        (r.faculty || '').toLowerCase().includes(q) ||
        (r.university || '').toLowerCase().includes(q)
    )

    const isProvisional = activeRows.some((r) => r.isProvisional)
    const tiebreakLabels = (activeTournament.swiss?.tiebreakOrder || [
      'buchholz_cut1',
      'buchholz',
      'wins',
      'direct_encounter',
      'drawing_of_lots',
    ]).join(' → ')

    // Find unresolved tied groups
    const tiedGroups: IndividualStanding[][] = []
    let idx = 0
    while (idx < activeRows.length) {
      if (activeRows[idx].tiedRankLabel.includes('-')) {
        const lbl = activeRows[idx].tiedRankLabel
        const grp = activeRows.filter((r) => r.tiedRankLabel === lbl)
        tiedGroups.push(grp)
        idx += grp.length
      } else {
        idx++
      }
    }

    const handleExportStandings = (fmt: 'csv' | 'xlsx') => {
      const headers = [
        'Rank',
        'Player',
        'Category',
        'Rating',
        'Points',
        'Played',
        'Wins',
        'Draws',
        'Losses',
        'Buchholz Cut-1',
        'Buchholz',
        'Direct Encounter',
      ]
      const rows = filteredRows.map((r) => [
        r.tiedRankLabel,
        r.fullName,
        r.gender,
        r.rating ?? '',
        r.points,
        r.played,
        r.wins,
        r.draws,
        r.losses,
        r.buchholzCut1,
        r.buchholz,
        r.directEncounterApplied ? String(r.directEncounterScore) : '—',
      ])
      const base = `${activeTournament.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}-${indTab}-standings`
      if (fmt === 'csv') {
        downloadBlob(new Blob([serializeCsv(headers, rows)], { type: 'text/csv;charset=utf-8;' }), `${base}.csv`)
      } else {
        const bytes = buildXlsx('Standings', headers, rows)
        const buf = new ArrayBuffer(bytes.byteLength)
        new Uint8Array(buf).set(bytes)
        downloadBlob(
          new Blob([buf], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          }),
          `${base}.xlsx`
        )
      }
    }

    return (
      <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: '24px', fontWeight: 800, margin: 0 }}>{t.v3.nav.standings}</h2>
              <span className={`badge ${isProvisional ? 'badge-warning' : 'badge-success'}`}>
                {isProvisional ? t.v3.common.provisionalStatus : t.v3.common.officialFinalStatus}
              </span>
            </div>
            <p className="text-xs text-tertiary" style={{ margin: '4px 0 0' }}>
              {t.v3.common.tiebreakPriority}: {tiebreakLabels}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button className="btn btn-secondary btn-sm" onClick={() => handleExportStandings('csv')}>
              <Download size={14} /> {t.v3.standings.exportCsv}
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => handleExportStandings('xlsx')}>
              <FileSpreadsheet size={14} /> {t.v3.standings.exportXlsx}
            </button>
          </div>
        </div>

        {/* Category Classification Tabs */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', maxWidth: '100%' }}>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', maxWidth: '100%' }}>
            <button
              className={`btn btn-sm ${indTab === 'overall' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setIndTab('overall')}
            >
              <Trophy size={14} /> {t.v3.standings.overall} ({individualBundle.overall.length})
            </button>
            {activeTournament.regulations?.categories.separateMenAndWomen && (
              <>
                <button
                  className={`btn btn-sm ${indTab === 'men' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setIndTab('men')}
                >
                  <User size={14} /> {t.v3.standings.men} ({individualBundle.menCount})
                </button>
                <button
                  className={`btn btn-sm ${indTab === 'women' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setIndTab('women')}
                >
                  <Award size={14} /> {t.v3.standings.women} ({individualBundle.womenCount})
                </button>
              </>
            )}
          </div>

          <div style={{ position: 'relative', flex: '1 1 180px', minWidth: 0, maxWidth: '100%' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
            <input
              className="form-input"
              style={{ paddingLeft: '32px' }}
              placeholder={t.v3.participants.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Female Prize Minimum Threshold / Category Verification Banner */}
        {activeTournament.regulations?.categories.separateMenAndWomen &&
          !individualBundle.femalePrizesAwarded &&
          (indTab === 'women' || indTab === 'overall') && (
            <div className="card" style={{ padding: '12px 16px', borderLeft: '4px solid var(--warning)', display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px' }}>
              <AlertTriangle size={16} style={{ color: 'var(--warning)', flexShrink: 0 }} />
              <span>
                {individualBundle.femalePrizesStatus === 'unverified'
                  ? t.v3.standings.femalePrizesUnverified
                  : t.v3.standings.femalePrizesNotAwarded}
              </span>
            </div>
          )}

        {/* Unresolved Ties / Drawing of Lots Notice */}
        {tiedGroups.length > 0 && isAuthorizedArbiter && (
          <div className="card" style={{ padding: '12px 16px', borderLeft: '4px solid var(--brand-violet)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <span className="text-sm">
              <strong>{tiedGroups.length}</strong> {t.v3.common.tiesRemaining}
            </span>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {tiedGroups.map((grp, i) => (
                <button
                  key={i}
                  className="btn btn-xs btn-secondary"
                  onClick={() => {
                    setLotsModalGroup(grp)
                    setLotsOrder(grp.map((g) => g.participantId))
                    setLotsNote('')
                  }}
                >
                  <Shuffle size={12} /> {t.v3.standings.recordLots} ({grp[0].tiedRankLabel})
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Standings Table */}
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          {filteredRows.length === 0 ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
              {t.v3.standings.noStandingsYet}
            </div>
          ) : (
            <table className="w-full" style={{ fontSize: '13px', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>
                  <th style={{ padding: '11px', textAlign: 'center' }}>{t.v3.standings.rank}</th>
                  <th style={{ padding: '11px', textAlign: 'left' }}>{t.v3.standings.player}</th>
                  <th style={{ padding: '11px', textAlign: 'center' }}>{t.v3.standings.category}</th>
                  <th style={{ padding: '11px', textAlign: 'center' }}>{t.v3.participants.rating}</th>
                  <th style={{ padding: '11px', textAlign: 'center' }}>{t.v3.standings.points}</th>
                  <th style={{ padding: '11px', textAlign: 'center' }}>{t.v3.standings.played}</th>
                  <th style={{ padding: '11px', textAlign: 'center' }}>W</th>
                  <th style={{ padding: '11px', textAlign: 'center' }}>D</th>
                  <th style={{ padding: '11px', textAlign: 'center' }}>L</th>
                  <th style={{ padding: '11px', textAlign: 'center' }}>{t.v3.standings.bhCut1}</th>
                  <th style={{ padding: '11px', textAlign: 'center' }}>{t.v3.standings.buchholz}</th>
                  <th style={{ padding: '11px', textAlign: 'center' }}>{t.v3.standings.directEncounter}</th>
                  <th style={{ padding: '11px', textAlign: 'right' }}>{t.v3.common.details}</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((s) => {
                  const isTop3 = s.rank <= 3
                  return (
                    <tr
                      key={s.participantId}
                      style={{
                        borderTop: '1px solid var(--border-light)',
                        background: isTop3 ? `rgba(37, 99, 235, ${0.1 - (s.rank - 1) * 0.025})` : 'transparent',
                      }}
                    >
                      <td style={{ padding: '10px', textAlign: 'center', fontWeight: 800, color: isTop3 ? '#3b82f6' : 'var(--text-secondary)' }}>
                        {s.tiedRankLabel}
                      </td>
                      <td style={{ padding: '10px' }}>
                        <div style={{ fontWeight: 600 }}>
                          {s.fullName}
                          {s.registrationStatus === 'withdrawn' && (
                            <span className="badge badge-error" style={{ marginLeft: '6px', fontSize: '9px' }}>W/D</span>
                          )}
                        </div>
                        {(s.faculty || s.university) && (
                          <div className="text-xs text-tertiary">
                            {[s.faculty, s.university].filter(Boolean).join(' • ')}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '10px', textAlign: 'center', textTransform: 'capitalize' }}>
                        {s.gender === 'male'
                          ? t.v3.standings.men
                          : s.gender === 'female'
                            ? t.v3.standings.women
                            : s.gender}
                      </td>
                      <td style={{ padding: '10px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                        {s.rating ?? '—'}
                      </td>
                      <td style={{ padding: '10px', textAlign: 'center', fontWeight: 800, fontSize: '14px', color: 'var(--brand-violet)' }}>
                        {s.points}
                      </td>
                      <td style={{ padding: '10px', textAlign: 'center' }}>{s.played}</td>
                      <td style={{ padding: '10px', textAlign: 'center', color: 'var(--success)' }}>{s.wins}</td>
                      <td style={{ padding: '10px', textAlign: 'center', color: 'var(--text-secondary)' }}>{s.draws}</td>
                      <td style={{ padding: '10px', textAlign: 'center', color: 'var(--error)' }}>{s.losses}</td>
                      <td style={{ padding: '10px', textAlign: 'center', fontWeight: 600 }}>{s.buchholzCut1.toFixed(1)}</td>
                      <td style={{ padding: '10px', textAlign: 'center' }}>{s.buchholz.toFixed(1)}</td>
                      <td style={{ padding: '10px', textAlign: 'center' }} className="text-xs">
                        {s.directEncounterApplied ? `${s.directEncounterScore}` : '—'}
                      </td>
                      <td style={{ padding: '10px', textAlign: 'right' }}>
                        <button
                          className="btn btn-xs btn-ghost"
                          onClick={() => setInspectRow(s)}
                          title={t.v3.standings.tiebreakInspector}
                        >
                          <Calculator size={14} /> {t.v3.common.details}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Tiebreak Calculation Inspector Modal */}
        {inspectRow && (
          <div className="modal-overlay" onClick={() => setInspectRow(null)}>
            <div className="modal modal-lg" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '720px' }}>
              <div className="modal-header">
                <h3 className="modal-title">{t.v3.common.tiebreakAudit} — {inspectRow.fullName}</h3>
              </div>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="grid-responsive-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', fontSize: '12px' }}>
                  <div style={{ padding: '8px', background: 'var(--bg-elevated)', borderRadius: '6px' }}>
                    {t.v3.standings.points}: <strong>{inspectRow.points}</strong>
                  </div>
                  <div style={{ padding: '8px', background: 'var(--bg-elevated)', borderRadius: '6px' }}>
                    {t.v3.standings.bhCut1}: <strong>{inspectRow.buchholzCut1.toFixed(2)}</strong>
                  </div>
                  <div style={{ padding: '8px', background: 'var(--bg-elevated)', borderRadius: '6px' }}>
                    {t.v3.standings.buchholz}: <strong>{inspectRow.buchholz.toFixed(2)}</strong>
                  </div>
                  <div style={{ padding: '8px', background: 'var(--bg-elevated)', borderRadius: '6px' }}>
                    {t.v3.standings.wins} / {t.v3.standings.directEncounter}: <strong>{inspectRow.wins} / {inspectRow.directEncounterApplied ? inspectRow.directEncounterScore : '—'}</strong>
                  </div>
                </div>

                <div className="text-xs text-tertiary">
                  {t.v3.common.buchholzMode}: <strong>{activeTournament.swiss?.unplayedBuchholzMode || 'fide_virtual'}</strong>
                  {' '}• {t.v3.common.dropCut1Hint}
                </div>

                <div className="table-container" style={{ overflowX: 'auto' }}>
                  <table className="w-full" style={{ fontSize: '12px', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-elevated)', textAlign: 'left' }}>
                        <th style={{ padding: '6px 8px' }}>{t.v3.common.rd}</th>
                        <th style={{ padding: '6px 8px' }}>{t.v3.common.color}</th>
                        <th style={{ padding: '6px 8px' }}>{t.v3.common.opponent}</th>
                        <th style={{ padding: '6px 8px' }}>{t.v3.rounds.result}</th>
                        <th style={{ padding: '6px 8px' }}>{t.v3.common.playerPts}</th>
                        <th style={{ padding: '6px 8px' }}>{t.v3.common.oppRaw}</th>
                        <th style={{ padding: '6px 8px' }}>{t.v3.common.bhContrib}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inspectRow.tiebreakBreakdown.map((d) => (
                        <tr
                          key={d.roundNumber}
                          style={{
                            borderTop: '1px solid var(--border-light)',
                            opacity: d.droppedInCut1 ? 0.55 : 1,
                            textDecoration: d.droppedInCut1 ? 'line-through' : 'none',
                          }}
                        >
                          <td style={{ padding: '6px 8px' }}>R{d.roundNumber}</td>
                          <td style={{ padding: '6px 8px' }}>{d.color}</td>
                          <td style={{ padding: '6px 8px' }}>{d.opponentName}</td>
                          <td style={{ padding: '6px 8px' }}>{d.result || '—'}</td>
                          <td style={{ padding: '6px 8px' }}>{d.playerPointsEarned}</td>
                          <td style={{ padding: '6px 8px' }}>{d.opponentRawScore}</td>
                          <td style={{ padding: '6px 8px', fontWeight: 600 }}>
                            {d.opponentBuchholzScore.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="modal-footer">
                <button className="btn btn-primary" onClick={() => setInspectRow(null)}>{t.v3.common.close}</button>
              </div>
            </div>
          </div>
        )}

        {/* Drawing of Lots Arbiter Modal */}
        {lotsModalGroup && (
          <div className="modal-overlay" onClick={() => setLotsModalGroup(null)}>
            <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
              <div className="modal-header">
                <h3 className="modal-title">{t.v3.standings.recordLots} ({lotsModalGroup[0].tiedRankLabel})</h3>
              </div>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <p className="text-xs text-tertiary">
                  {t.v3.common.lotsOrderHint}
                </p>
                {lotsOrder.map((pid, idx) => {
                  const p = lotsModalGroup.find((g) => g.participantId === pid)
                  return (
                    <div key={pid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: 'var(--bg-elevated)', borderRadius: '6px' }}>
                      <span><strong>{idx + 1}.</strong> {p?.fullName}</span>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          className="btn btn-xs btn-ghost"
                          disabled={idx === 0}
                          onClick={() => {
                            const next = [...lotsOrder]
                            ;[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]
                            setLotsOrder(next)
                          }}
                        >
                          ↑
                        </button>
                        <button
                          className="btn btn-xs btn-ghost"
                          disabled={idx === lotsOrder.length - 1}
                          onClick={() => {
                            const next = [...lotsOrder]
                            ;[next[idx + 1], next[idx]] = [next[idx], next[idx + 1]]
                            setLotsOrder(next)
                          }}
                        >
                          ↓
                        </button>
                      </div>
                    </div>
                  )
                })}
                <div className="form-group mb-0">
                  <label className="form-label">{t.v3.common.protocolNote} *</label>
                  <input
                    className="form-input"
                    placeholder={t.v3.common.protocolPlaceholder}
                    value={lotsNote}
                    onChange={(e) => setLotsNote(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button className="btn btn-ghost" onClick={() => setLotsModalGroup(null)}>{t.actions.cancel}</button>
                <button
                  className="btn btn-primary"
                  disabled={!lotsNote.trim()}
                  onClick={() => {
                    recordDrawingOfLots(
                      activeTournament.id,
                      {
                        groupScore: lotsModalGroup[0].points,
                        tiedEntityIds: lotsModalGroup.map((g) => g.participantId),
                        orderedEntityIds: lotsOrder,
                        recordedBy: currentUser?.name || 'Arbiter',
                        note: lotsNote,
                      },
                      actor
                    )
                    setLotsModalGroup(null)
                  }}
                >
                  {t.v3.common.saveDecision}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  // =========================================================================
  // TEAM TOURNAMENT STANDINGS (Preserved & Fixed 9-column Alignment)
  // =========================================================================
  const teams = getWorkspaceTeams(activeTournament.id)
  const players = getWorkspacePlayers(activeTournament.id)
  const rounds = activeTournament.rounds
  const isSwissTeam = activeTournament.format === 'swiss'

  const teamStandings = (() => {
    if (isSwissTeam) {
      return calculateSwissTeamStandings(activeTournament, teams, players, 'all')
    } else if (activeTournament.format === 'knockout') {
      return calculateKnockoutStandings(activeTournament, teams, players, 'all')
    } else {
      return calculateTeamStandings(teams, players, rounds, activeTournament.rankingMode, 'all')
    }
  })()

  const playerStandings = calculateIndividualStandings(
    teams,
    players,
    rounds,
    activeTournament.blackHandicapEnabled || false,
    activeTournament.blackHandicapValue || 0.1,
    'all'
  )
  const deskStandings = calculateDeskStandings(
    teams,
    players,
    rounds,
    activeTournament.blackHandicapEnabled || false,
    activeTournament.blackHandicapValue || 0.1,
    'all'
  )

  return (
    <div className="animate-fade-in">
      <div className="mb-lg">
        <h2 className="text-xl font-bold text-primary">{t.nav.standings}</h2>
        <p className="text-sm text-tertiary">{t.common.tournamentRankings}</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-xs mb-lg p-xs" style={{ background: 'var(--bg-elevated)', borderRadius: '10px', border: '1px solid var(--border-light)', width: 'fit-content', maxWidth: '100%', flexWrap: 'wrap' }}>
        <button className={`btn ${teamTab === 'teams' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTeamTab('teams')} style={{ gap: '6px' }}>
          <Trophy size={16} /> {t.common.teamsTab}
        </button>
        <button className={`btn ${teamTab === 'players' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTeamTab('players')} style={{ gap: '6px' }}>
          <User size={16} /> {t.common.playersTab}
        </button>
        <button className={`btn ${teamTab === 'desks' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTeamTab('desks')} style={{ gap: '6px' }}>
          <Users size={16} /> {t.common.desksTab}
        </button>
      </div>

      {/* Teams Table (Fixed Header/Cell Column Parity) */}
      {teamTab === 'teams' && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          {teamStandings.length === 0 ? (
            <div className="p-xl text-center text-tertiary">{t.common.noStandingsData}</div>
          ) : (
            <table className="w-full" style={{ fontSize: '14px', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>
                  <th style={{ padding: '12px', textAlign: 'center', width: '50px' }}>{t.standings.rank}</th>
                  <th style={{ padding: '12px', textAlign: 'left' }}>{t.standings.team}</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>{t.standings.pts}</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>{t.standings.won}</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>{t.standings.drawn}</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>{t.standings.lost}</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>{isSwissTeam ? 'BH Cut-1' : 'TB-Desk'}</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>{isSwissTeam ? t.standings.buchholzShort : 'TB-Black'}</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>{isSwissTeam ? t.standings.sonnebornBergerShort : 'Wins'}</th>
                </tr>
              </thead>
              <tbody>
                {teamStandings.map((s, idx) => (
                  <tr key={s.teamId} style={{ borderTop: '1px solid var(--border-light)' }}>
                    <td style={{ padding: '12px', textAlign: 'center', fontWeight: 700 }}>{idx + 1}</td>
                    <td style={{ padding: '12px', fontWeight: 600 }}>{s.teamName}</td>
                    <td style={{ padding: '12px', textAlign: 'center', fontWeight: 700 }}>{s.points}</td>
                    <td style={{ padding: '12px', textAlign: 'center', color: 'var(--success)' }}>{s.matchWins}</td>
                    <td style={{ padding: '12px', textAlign: 'center', color: 'var(--text-secondary)' }}>{s.matchDraws}</td>
                    <td style={{ padding: '12px', textAlign: 'center', color: 'var(--error)' }}>{s.matchLosses}</td>
                    <td style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
                      {isSwissTeam ? (s.buchholzCut1 ?? 0).toFixed(1) : s.tbDesk.toFixed(2)}
                    </td>
                    <td style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
                      {isSwissTeam ? (s.buchholz ?? 0).toFixed(1) : s.tbBlack.toFixed(2)}
                    </td>
                    <td style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
                      {isSwissTeam ? (s.sonnebornBerger ?? 0).toFixed(1) : s.totalWins}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Players Table */}
      {teamTab === 'players' && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          {playerStandings.length === 0 ? (
            <div className="p-xl text-center text-tertiary">{t.v3.standings.noStandingsYet}</div>
          ) : (
            <table className="w-full" style={{ fontSize: '14px' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>
                  <th style={{ padding: '12px', textAlign: 'center' }}>#</th>
                  <th style={{ padding: '12px', textAlign: 'left' }}>{t.v3.standings.player}</th>
                  <th style={{ padding: '12px', textAlign: 'left' }}>{t.v3.standings.team}</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>{t.v3.common.desk}</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>{t.v3.standings.points}</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>W</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>D</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>L</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>TB-Desk</th>
                  <th style={{ padding: '12px', textAlign: 'center' }}>TB-Black</th>
                </tr>
              </thead>
              <tbody>
                {playerStandings.map((s) => (
                  <tr key={s.playerId} style={{ borderTop: '1px solid var(--border-light)' }}>
                    <td style={{ padding: '12px', textAlign: 'center', fontWeight: 700 }}>{s.rank}</td>
                    <td style={{ padding: '12px', fontWeight: 500 }}>{s.playerName}</td>
                    <td style={{ padding: '12px' }}>{teams.find((tm) => tm.id === s.teamId)?.code || s.teamName}</td>
                    <td style={{ padding: '12px', textAlign: 'center' }}>{s.deskNumber}</td>
                    <td style={{ padding: '12px', textAlign: 'center', fontWeight: 700 }}>{s.totalPoints}</td>
                    <td style={{ padding: '12px', textAlign: 'center', color: 'var(--success)' }}>{s.won}</td>
                    <td style={{ padding: '12px', textAlign: 'center' }}>{s.drawn}</td>
                    <td style={{ padding: '12px', textAlign: 'center', color: 'var(--error)' }}>{s.lost}</td>
                    <td style={{ padding: '12px', textAlign: 'center' }}>{s.tbDesk.toFixed(2)}</td>
                    <td style={{ padding: '12px', textAlign: 'center' }}>{s.tbBlack.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Desks Tables */}
      {teamTab === 'desks' && (
        <div className="grid grid-cols-2 gap-md">
          {deskStandings.length === 0 ? (
            <div className="card p-xl text-center text-tertiary col-span-2">{t.v3.standings.noStandingsYet}</div>
          ) : (
            deskStandings.map((desk) => (
              <div key={desk.deskNumber} className="card" style={{ padding: 0 }}>
                <div className="p-sm" style={{ background: 'var(--bg-elevated)', borderBottom: '1px solid var(--border-light)' }}>
                  <h3 className="font-bold text-sm text-primary">{t.v3.common.desk} {desk.deskNumber}</h3>
                </div>
                <table className="w-full" style={{ fontSize: '12px' }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '6px 8px' }}>#</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left' }}>{t.v3.standings.player}</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left' }}>{t.v3.standings.team}</th>
                      <th style={{ padding: '6px 8px' }}>{t.v3.standings.points}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {desk.standings.map((s) => (
                      <tr key={s.playerId} style={{ borderTop: '1px solid var(--border-light)' }}>
                        <td style={{ padding: '6px 8px', textAlign: 'center' }}>{s.rank}</td>
                        <td style={{ padding: '6px 8px' }}>{s.playerName}</td>
                        <td style={{ padding: '6px 8px' }}>{teams.find((tm) => tm.id === s.teamId)?.code}</td>
                        <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 700 }}>{s.totalPoints}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
