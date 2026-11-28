import { useState } from 'react'
import { Trophy, X } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTranslation } from '../../i18n'
import { getBrandingConfig } from '../../lib/branding'
import { bulkDraftToParticipantInput, type BulkPlayerDraft } from '../../lib/bulkPaste'
import { BUILT_IN_PRESETS, buildTournamentInputFromPreset } from '../../lib/presets'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import type { BrandingTemplate, TournamentFormat, TournamentInput, TournamentType } from '../../types'
import WizardParticipantsSection from './WizardParticipantsSection'

interface TournamentWizardProps {
  onClose: () => void
  onCreated: (tournamentId: string) => void
  initialEditingId?: string | null
}

export default function TournamentWizard({
  onClose,
  onCreated,
  initialEditingId = null,
}: TournamentWizardProps) {
  const { currentUser } = useAuth()
  const { t, tr, language } = useTranslation()
  const globalTeams = useWorkspaceStore((s) => s.globalTeams)
  const globalPlayers = useWorkspaceStore((s) => s.globalPlayers)
  const globalParticipants = useWorkspaceStore((s) => s.globalParticipants)
  const workspaces = useWorkspaceStore((s) => s.workspaces)
  const createWorkspace = useWorkspaceStore((s) => s.createWorkspace)
  const updateWorkspaceTournament = useWorkspaceStore((s) => s.updateWorkspaceTournament)
  const importParticipants = useWorkspaceStore((s) => s.importParticipants)

  const editingTournament = initialEditingId
    ? workspaces.find((w) => w.tournament.id === initialEditingId)?.tournament
    : undefined

  const [form, setForm] = useState<TournamentInput>(() => {
    if (editingTournament) {
      return {
        name: editingTournament.name,
        description: editingTournament.description || '',
        venue: editingTournament.venue,
        arbiter: editingTournament.arbiter,
        organization: editingTournament.organization,
        date: editingTournament.date,
        tournamentType: editingTournament.tournamentType || 'individual',
        brandingTemplate: editingTournament.brandingTemplate || 'curius',
        format: editingTournament.format,
        rankingMode: editingTournament.rankingMode || 'points',
        colorMode: editingTournament.colorMode || 'alternating',
        language: editingTournament.language || language,
        teamIds: editingTournament.teamIds || [],
        participantIds: editingTournament.participantIds || [],
        swiss: editingTournament.swiss,
        roundRobinConfig: editingTournament.roundRobinConfig,
        knockoutConfig: editingTournament.knockoutConfig,
        customConfig: editingTournament.customConfig,
        regulations: editingTournament.regulations,
      }
    }
    const base = buildTournamentInputFromPreset(BUILT_IN_PRESETS[0], { language })
    return {
      ...base,
      name: '',
      brandingTemplate: 'narxoz',
    }
  })

  const [error, setError] = useState<string | null>(null)
  const [stagedCheckedIds, setStagedCheckedIds] = useState<string[]>([])
  const [pendingDrafts, setPendingDrafts] = useState<BulkPlayerDraft[]>([])
  const actor = currentUser
    ? { userId: currentUser.id, userName: currentUser.name, userRole: currentUser.role }
    : undefined

  const selectedTemplate: BrandingTemplate = form.brandingTemplate || 'narxoz'
  const tType: TournamentType = form.tournamentType || 'individual'
  const format: TournamentFormat = form.format || 'swiss'

  const handleSelectTemplate = (tpl: BrandingTemplate) => {
    if (tpl === 'narxoz') {
      setForm((prev) => ({
        ...prev,
        brandingTemplate: 'narxoz',
        organization: editingTournament ? prev.organization : 'Narxoz University',
        venue: editingTournament ? prev.venue : 'Narxoz University, Almaty, Zhandosova 55',
      }))
    } else {
      setForm((prev) => ({
        ...prev,
        brandingTemplate: 'curius',
        organization: editingTournament ? prev.organization : '',
        venue: editingTournament ? prev.venue : '',
      }))
    }
  }

  const toggleTeam = (teamId: string) => {
    setForm((prev) => {
      const has = prev.teamIds.includes(teamId)
      return {
        ...prev,
        teamIds: has ? prev.teamIds.filter((id) => id !== teamId) : [...prev.teamIds, teamId],
      }
    })
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) {
      setError(tr('validation.required'))
      return
    }
    if (tType === 'team' && form.teamIds.length < 2 && !editingTournament) {
      setError(tr('validation.minTeamsRequired'))
      return
    }

    let finalParticipantIds = Array.from(
      new Set([...(form.participantIds || []), ...(tType === 'individual' ? stagedCheckedIds : [])])
    )
    if (tType === 'individual' && pendingDrafts.length > 0) {
      const toCreate: BulkPlayerDraft[] = []
      const existingMatched: string[] = []
      for (const draft of pendingDrafts) {
        const cleanName = draft.fullName.trim().toLowerCase()
        const cleanSid = draft.studentId.trim().toLowerCase()
        const found = globalParticipants.find(
          (gp) =>
            gp.fullName.trim().toLowerCase() === cleanName ||
            (cleanSid && gp.studentId && gp.studentId.trim().toLowerCase() === cleanSid)
        )
        if (found) existingMatched.push(found.id)
        else toCreate.push(draft)
      }
      const addedIds =
        toCreate.length > 0
          ? importParticipants(toCreate.map(bulkDraftToParticipantInput), {
              actor,
              sourceLabel: 'wizard_inline',
            }).addedIds
          : []
      finalParticipantIds = Array.from(new Set([...finalParticipantIds, ...existingMatched, ...addedIds]))
    }

    const payload: TournamentInput = {
      ...form,
      participantIds: finalParticipantIds,
    }

    if (editingTournament) {
      updateWorkspaceTournament(editingTournament.id, payload, {
        allowWhenRunning: true,
        actor,
        reason: 'Updated via Tournament Form',
      })
      onCreated(editingTournament.id)
      return
    }

    const id = createWorkspace(payload, actor)
    onCreated(id)
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal modal-lg"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '720px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
        data-testid="tournament-wizard-modal"
      >
        <div
          className="modal-header"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Trophy size={20} style={{ color: 'var(--brand-violet)' }} />
            <h3 className="modal-title" style={{ margin: 0 }}>
              {editingTournament ? t.v3.wizard.editTitle : t.v3.wizard.title}
            </h3>
          </div>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label={t.v3.common.close}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div className="modal-body" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {error && (
              <div className="auth-error-banner" role="alert">
                {error}
              </div>
            )}

            {/* ONLY TWO TEMPLATE CHOICES */}
            <div>
              <label className="form-label">{t.v3.wizard.chooseTemplate}</label>
              <div className="grid-responsive-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px' }}>
                {(['narxoz', 'curius'] as BrandingTemplate[]).map((tpl) => {
                  const cfg = getBrandingConfig(tpl, language)
                  const isSelected = selectedTemplate === tpl
                  return (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => handleSelectTemplate(tpl)}
                      data-testid={`wizard-template-${tpl}`}
                      style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        padding: '12px',
                        borderRadius: '12px',
                        border: isSelected ? `2px solid ${cfg.accentHex}` : '1px solid var(--border-color)',
                        backgroundColor: isSelected ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                      }}
                    >
                      <img
                        src={cfg.logoPath}
                        alt={cfg.badgeText}
                        style={{
                          width: '38px',
                          height: '38px',
                          objectFit: 'contain',
                          borderRadius: tpl === 'curius' ? '50%' : '6px',
                          flexShrink: 0,
                        }}
                      />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-primary)' }}>
                          {tpl === 'narxoz' ? t.v3.wizard.narxozName : t.v3.wizard.curiusName}
                        </div>
                        <div className="text-xs text-secondary" style={{ lineHeight: 1.35, marginTop: '2px' }}>
                          {tpl === 'narxoz' ? t.v3.wizard.narxozDesc : t.v3.wizard.curiusDesc}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Name + Type + Format */}
            <div>
              <label htmlFor="wizard-name" className="form-label">{t.v3.wizard.tournamentName} *</label>
              <input
                id="wizard-name"
                type="text"
                className="form-input"
                value={form.name}
                placeholder={tr('tournament.namePlaceholder')}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
              <div>
                <label className="form-label">{t.v3.wizard.tournamentType}</label>
                <select
                  className="form-select"
                  value={tType}
                  disabled={Boolean(editingTournament)}
                  onChange={(e) => setForm({ ...form, tournamentType: e.target.value as TournamentType })}
                  data-testid="wizard-type-select"
                >
                  <option value="individual">{t.v3.wizard.typeIndividual}</option>
                  <option value="team">{t.v3.wizard.typeTeam}</option>
                </select>
              </div>

              <div>
                <label className="form-label">{t.v3.wizard.format}</label>
                <select
                  className="form-select"
                  value={format}
                  disabled={Boolean(editingTournament)}
                  onChange={(e) => setForm({ ...form, format: e.target.value as TournamentFormat })}
                  data-testid="wizard-format-select"
                >
                  <option value="swiss">{tr('tournament.formatSwiss')}</option>
                  <option value="round_robin">{tr('tournament.formatRoundRobin')}</option>
                  <option value="knockout">{tr('tournament.formatKnockout')}</option>
                  <option value="custom">{tr('tournament.formatCustom')}</option>
                </select>
              </div>

              {format === 'swiss' && (
                <div>
                  <label className="form-label">{t.v3.wizard.roundsCount}</label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    className="form-input"
                    value={form.swiss?.rounds ?? 7}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        swiss: {
                          ...form.swiss!,
                          rounds: Math.max(1, Number(e.target.value) || 5),
                        },
                      })
                    }
                  />
                </div>
              )}
            </div>

            {/* Metadata */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
              <div>
                <label className="form-label">{t.v3.wizard.date}</label>
                <input
                  type="date"
                  className="form-input"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">{t.v3.wizard.venue}</label>
                <input
                  type="text"
                  className="form-input"
                  value={form.venue}
                  onChange={(e) => setForm({ ...form, venue: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">{t.v3.wizard.organizer}</label>
                <input
                  type="text"
                  className="form-input"
                  value={form.organization}
                  onChange={(e) => setForm({ ...form, organization: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label">{t.v3.wizard.chiefArbiter}</label>
                <input
                  type="text"
                  className="form-input"
                  value={form.arbiter}
                  onChange={(e) => setForm({ ...form, arbiter: e.target.value })}
                />
              </div>
            </div>

            {/* Category Rules for Individual */}
            {tType === 'individual' && form.regulations && (
              <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={form.regulations.categories.separateMenAndWomen}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        regulations: {
                          ...form.regulations!,
                          categories: {
                            ...form.regulations!.categories,
                            separateMenAndWomen: e.target.checked,
                          },
                        },
                      })
                    }
                  />
                  {t.v3.wizard.separateMenWomen}
                </label>
                {form.regulations.categories.separateMenAndWomen && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span className="text-xs text-secondary">{t.v3.wizard.minFemaleForPrizes}:</span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      className="form-input"
                      style={{ width: '80px', padding: '4px 8px' }}
                      value={form.regulations.categories.minFemaleParticipantsForPrizes}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          regulations: {
                            ...form.regulations!,
                            categories: {
                              ...form.regulations!.categories,
                              minFemaleParticipantsForPrizes: Math.max(1, Number(e.target.value) || 3),
                            },
                          },
                        })
                      }
                    />
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Participants / Teams Selector */}
            <WizardParticipantsSection
              tournamentType={tType}
              globalParticipants={globalParticipants}
              selectedParticipantIds={form.participantIds || []}
              stagedCheckedIds={stagedCheckedIds}
              pendingDrafts={pendingDrafts}
              onChangeParticipantIds={(ids) => setForm({ ...form, participantIds: ids })}
              onChangeStagedCheckedIds={setStagedCheckedIds}
              onChangePendingDrafts={setPendingDrafts}
              globalTeams={globalTeams}
              globalPlayers={globalPlayers}
              selectedTeamIds={form.teamIds}
              onToggleTeam={toggleTeam}
            />
          </div>

          <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t.v3.wizard.cancelButton}
            </button>
            <button type="submit" className="btn btn-primary" data-testid="wizard-submit-btn">
              {editingTournament ? t.v3.wizard.saveButton : t.v3.wizard.createButton}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
