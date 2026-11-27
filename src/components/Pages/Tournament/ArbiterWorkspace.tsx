import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  ClipboardList,
  Gavel,
  RotateCcw,
  Search,
  ShieldAlert,
  UserMinus,
} from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { GameResult } from '../../../types'

type ArbiterTab = 'disputes' | 'withdrawals' | 'audit' | 'snapshots'

export default function ArbiterWorkspace() {
  const { currentUser } = useAuth()
  const activeTournament = useWorkspaceStore((s) => s.getActiveTournament())
  const globalParticipants = useWorkspaceStore((s) => s.globalParticipants)
  const auditLog = useWorkspaceStore((s) => s.auditLog)
  const enterResult = useWorkspaceStore((s) => s.enterResult)
  const verifyGameResult = useWorkspaceStore((s) => s.verifyGameResult)
  const withdrawParticipant = useWorkspaceStore((s) => s.withdrawParticipant)
  const reinstateParticipant = useWorkspaceStore((s) => s.reinstateParticipant)
  const rollbackLastRound = useWorkspaceStore((s) => s.rollbackLastRound)
  const getRecoverySnapshots = useWorkspaceStore((s) => s.getRecoverySnapshots)
  const createRecoverySnapshot = useWorkspaceStore((s) => s.createRecoverySnapshot)
  const restoreRecoverySnapshot = useWorkspaceStore((s) => s.restoreRecoverySnapshot)

  const [tab, setTab] = useState<ArbiterTab>('disputes')
  const [auditSearch, setAuditSearch] = useState('')
  const [snapshotList, setSnapshotList] = useState(() => getRecoverySnapshots())

  const actor = currentUser
    ? { userId: currentUser.id, userName: currentUser.name, userRole: currentUser.role }
    : undefined
  const isAuthorized = currentUser?.role === 'admin' || currentUser?.role === 'arbiter'

  const participants = useMemo(() => {
    if (!activeTournament) return []
    const ids = new Set(activeTournament.participantIds || [])
    return globalParticipants.filter((p) => ids.has(p.id))
  }, [activeTournament, globalParticipants])

  const pMap = useMemo(() => new Map(participants.map((p) => [p.id, p])), [participants])

  const disputedAndUnverified = useMemo(() => {
    if (!activeTournament) return []
    const items: Array<{
      roundNumber: number
      boardNumber: number
      whiteName: string
      blackName: string
      gameId: string
      result: GameResult | null
      verified: boolean
      note?: string
    }> = []

    for (const r of activeTournament.rounds) {
      for (const m of r.matches) {
        for (const g of m.games) {
          if (g.result === 'DISPUTED' || (g.result !== null && !g.verified)) {
            items.push({
              roundNumber: r.roundNumber,
              boardNumber: m.boardNumber || g.deskNumber,
              whiteName: pMap.get(g.whitePlayerId)?.fullName || g.whitePlayerId,
              blackName: g.blackPlayerId === 'BYE' ? 'BYE' : pMap.get(g.blackPlayerId)?.fullName || g.blackPlayerId,
              gameId: g.id,
              result: g.result,
              verified: Boolean(g.verified),
              note: g.arbiterNote,
            })
          }
        }
      }
    }
    return items
  }, [activeTournament, pMap])

  const filteredLogs = useMemo(() => {
    const q = auditSearch.toLowerCase().trim()
    return auditLog.filter((entry) => {
      if (activeTournament && entry.tournamentId && entry.tournamentId !== activeTournament.id) {
        return false
      }
      if (!q) return true
      return (
        entry.action.toLowerCase().includes(q) ||
        entry.userName.toLowerCase().includes(q) ||
        entry.entityType.toLowerCase().includes(q) ||
        (entry.reason || '').toLowerCase().includes(q)
      )
    })
  }, [auditLog, activeTournament, auditSearch])

  if (!activeTournament) {
    return (
      <div className="empty-state">
        <Gavel size={48} className="text-tertiary mb-md" />
        <h3>No Active Tournament</h3>
        <p>Select a tournament to open the Arbiter Operations Workspace.</p>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: 800, margin: 0 }}>Arbiter & Chief Official Workspace</h2>
          <p className="text-xs text-tertiary" style={{ margin: '4px 0 0' }}>
            {activeTournament.name} • Disputes, result verification, withdrawals, rollbacks & immutable audit log
          </p>
        </div>

        {activeTournament.rounds.length > 0 && isAuthorized && (
          <button
            className="btn btn-sm btn-secondary"
            style={{ color: 'var(--error)' }}
            onClick={() => {
              const reason = prompt(`Rollback Round ${activeTournament.rounds.length}? Enter audit reason:`)
              if (reason) rollbackLastRound(reason, actor)
            }}
          >
            <RotateCcw size={14} /> Rollback Last Round
          </button>
        )}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {[
          { id: 'disputes', label: `Disputes & Unverified (${disputedAndUnverified.length})`, icon: ShieldAlert },
          { id: 'withdrawals', label: 'Withdrawals & Reinstatements', icon: UserMinus },
          { id: 'audit', label: `Audit Log (${filteredLogs.length})`, icon: ClipboardList },
          { id: 'snapshots', label: 'Recovery Snapshots', icon: RotateCcw },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => {
              setTab(item.id as ArbiterTab)
              if (item.id === 'snapshots') setSnapshotList(getRecoverySnapshots())
            }}
            className={`btn btn-sm ${tab === item.id ? 'btn-primary' : 'btn-secondary'}`}
          >
            <item.icon size={14} /> {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: DISPUTES & UNVERIFIED */}
      {tab === 'disputes' && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          {disputedAndUnverified.length === 0 ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--success)' }}>
              <CheckCircle2 size={28} style={{ margin: '0 auto 8px' }} />
              <div>All entered results are verified and there are zero disputed games.</div>
            </div>
          ) : (
            <table className="w-full" style={{ fontSize: '13px', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', textAlign: 'left', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>
                  <th style={{ padding: '10px' }}>Round / Bd</th>
                  <th style={{ padding: '10px' }}>Matchup</th>
                  <th style={{ padding: '10px' }}>Current Result</th>
                  <th style={{ padding: '10px' }}>Note</th>
                  <th style={{ padding: '10px', textAlign: 'right' }}>Arbiter Action</th>
                </tr>
              </thead>
              <tbody>
                {disputedAndUnverified.map((item) => (
                  <tr key={item.gameId} style={{ borderTop: '1px solid var(--border-light)' }}>
                    <td style={{ padding: '10px' }}>R{item.roundNumber} · Bd {item.boardNumber}</td>
                    <td style={{ padding: '10px', fontWeight: 600 }}>{item.whiteName} vs {item.blackName}</td>
                    <td style={{ padding: '10px' }}>
                      <span className={`badge ${item.result === 'DISPUTED' ? 'badge-warning' : 'badge-info'}`}>
                        {item.result}
                      </span>
                    </td>
                    <td style={{ padding: '10px' }} className="text-xs text-tertiary">{item.note || '—'}</td>
                    <td style={{ padding: '10px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        {item.result === 'DISPUTED' ? (
                          (['1-0', '0.5-0.5', '0-1', '1-0F', '0-1F', '0-0F'] as GameResult[]).map((res) => (
                            <button
                              key={res}
                              className="btn btn-xs btn-secondary"
                              onClick={() => {
                                const reason = prompt(`Resolve dispute as ${res}. Enter ruling note:`)
                                if (reason) {
                                  enterResult(item.gameId, res, { actor, reason, note: reason, verified: true })
                                }
                              }}
                            >
                              {res}
                            </button>
                          ))
                        ) : (
                          <button
                            className="btn btn-xs btn-primary"
                            onClick={() => verifyGameResult(item.gameId, true, actor)}
                          >
                            <CheckCircle2 size={13} /> Verify
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 2: WITHDRAWALS */}
      {tab === 'withdrawals' && (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="w-full" style={{ fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--bg-elevated)', textAlign: 'left', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>
                <th style={{ padding: '10px' }}>Participant</th>
                <th style={{ padding: '10px' }}>Status</th>
                <th style={{ padding: '10px' }}>Withdrawal Reason</th>
                <th style={{ padding: '10px', textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {participants.map((p) => (
                <tr key={p.id} style={{ borderTop: '1px solid var(--border-light)' }}>
                  <td style={{ padding: '10px', fontWeight: 600 }}>{p.fullName}</td>
                  <td style={{ padding: '10px' }}>{p.registrationStatus}</td>
                  <td style={{ padding: '10px' }} className="text-xs text-tertiary">{p.withdrawnReason || '—'}</td>
                  <td style={{ padding: '10px', textAlign: 'right' }}>
                    {p.registrationStatus === 'withdrawn' ? (
                      <button
                        className="btn btn-xs btn-secondary"
                        onClick={() => reinstateParticipant(p.id, { actor, reason: 'Arbiter reinstatement' })}
                      >
                        Reinstate
                      </button>
                    ) : (
                      <button
                        className="btn btn-xs btn-ghost"
                        style={{ color: 'var(--warning)' }}
                        onClick={() => {
                          const reason = prompt(`Withdraw ${p.fullName}? Enter reason:`)
                          if (reason) {
                            withdrawParticipant(p.id, {
                              tournamentId: activeTournament.id,
                              roundNumber: activeTournament.rounds.length,
                              reason,
                              actor,
                            })
                          }
                        }}
                      >
                        Withdraw
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: AUDIT LOG */}
      {tab === 'audit' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ position: 'relative', maxWidth: '340px' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
            <input
              className="form-input"
              style={{ paddingLeft: '32px' }}
              placeholder="Filter audit log by action, user, reason..."
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
            />
          </div>
          <div className="card" style={{ padding: 0, overflowX: 'auto', maxHeight: '420px' }}>
            <table className="w-full" style={{ fontSize: '12px', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', textAlign: 'left', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>
                  <th style={{ padding: '10px' }}>Timestamp</th>
                  <th style={{ padding: '10px' }}>Actor</th>
                  <th style={{ padding: '10px' }}>Action</th>
                  <th style={{ padding: '10px' }}>Entity</th>
                  <th style={{ padding: '10px' }}>Reason / Change</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((log) => (
                  <tr key={log.id} style={{ borderTop: '1px solid var(--border-light)' }}>
                    <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }} className="text-tertiary">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <strong>{log.userName}</strong> <span className="text-tertiary">({log.userRole})</span>
                    </td>
                    <td style={{ padding: '8px 10px', fontFamily: 'monospace' }}>{log.action}</td>
                    <td style={{ padding: '8px 10px' }}>{log.entityType}</td>
                    <td style={{ padding: '8px 10px' }}>
                      {log.reason && <div><strong>Reason:</strong> {log.reason}</div>}
                      {log.previousValue !== undefined && (
                        <div className="text-tertiary">Prev: {JSON.stringify(log.previousValue)}</div>
                      )}
                      {log.newValue !== undefined && (
                        <div className="text-tertiary">New: {JSON.stringify(log.newValue)}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: RECOVERY SNAPSHOTS */}
      {tab === 'snapshots' && (
        <div className="card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="text-sm text-secondary">
              Automatic & manual recovery snapshots stored locally before destructive edits.
            </div>
            <button
              className="btn btn-sm btn-primary"
              onClick={() => {
                createRecoverySnapshot(`Manual snapshot (${new Date().toLocaleTimeString()})`)
                setSnapshotList(getRecoverySnapshots())
              }}
            >
              Create Snapshot Now
            </button>
          </div>
          {snapshotList.length === 0 ? (
            <div className="text-xs text-tertiary">No snapshots saved yet.</div>
          ) : (
            snapshotList.map((s) => (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: 'var(--bg-elevated)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '13px' }}>{s.label}</div>
                  <div className="text-xs text-tertiary">{new Date(s.createdAt).toLocaleString()}</div>
                </div>
                <button
                  className="btn btn-xs btn-secondary"
                  onClick={() => {
                    if (confirm(`Restore snapshot "${s.label}"? Current unsaved changes will be backed up first.`)) {
                      restoreRecoverySnapshot(s.id)
                    }
                  }}
                >
                  Restore
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
