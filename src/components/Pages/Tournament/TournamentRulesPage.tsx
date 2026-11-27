import { useState } from 'react'
import { CheckCircle2, Shield } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { useTranslation } from '../../../i18n'
import { getBrandingConfig, resolveBrandingTemplate } from '../../../lib/branding'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { BrandingTemplate } from '../../../types'

export default function TournamentRulesPage() {
  const { t, language } = useTranslation()
  const { currentUser } = useAuth()
  const activeTournament = useWorkspaceStore((s) => s.getActiveTournament())
  const updateWorkspaceTournament = useWorkspaceStore((s) => s.updateWorkspaceTournament)

  const [savedNotice, setSavedNotice] = useState(false)

  if (!activeTournament) {
    return (
      <div className="empty-state">
        <Shield size={52} className="empty-state-icon" />
        <h3>{t.tournament.noTournament}</h3>
        <p>{t.tournament.createFirst}</p>
      </div>
    )
  }

  const currentTemplate = resolveBrandingTemplate(activeTournament)
  const branding = getBrandingConfig(currentTemplate, language)
  const actor = currentUser
    ? { userId: currentUser.id, userName: currentUser.name, userRole: currentUser.role }
    : undefined

  const handleSelectTemplate = (template: BrandingTemplate) => {
    updateWorkspaceTournament(
      activeTournament.id,
      { brandingTemplate: template },
      { allowWhenRunning: true, actor, reason: `Switched template to ${template}` }
    )
    setSavedNotice(true)
    setTimeout(() => setSavedNotice(false), 2500)
  }

  const handleFieldUpdate = (patch: Record<string, any>) => {
    updateWorkspaceTournament(activeTournament.id, patch, {
      allowWhenRunning: true,
      actor,
      reason: 'Updated tournament rules',
    })
    setSavedNotice(true)
    setTimeout(() => setSavedNotice(false), 2500)
  }

  const tiebreaks =
    activeTournament.swiss?.tiebreakOrder || [
      'buchholz_cut1',
      'buchholz',
      'wins',
      'direct_encounter',
      'drawing_of_lots',
    ]

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
            {t.v3.rules.title}
          </h2>
          <p className="text-secondary text-sm" style={{ margin: '4px 0 0' }}>
            {t.v3.rules.subtitle}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px', borderRadius: '10px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)' }}>
          <img src={branding.logoPath} alt={branding.brandTitle} style={{ width: '24px', height: '24px', objectFit: 'contain' }} />
          <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>{branding.badgeText}</span>
        </div>
      </div>

      {savedNotice && (
        <div className="card" style={{ padding: '10px 16px', borderLeft: '4px solid var(--success)', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--success)' }}>
          <CheckCircle2 size={16} />
          <span className="text-sm font-medium">{t.v3.rules.savedSuccess}</span>
        </div>
      )}

      {/* Template Switcher: ONLY TWO TEMPLATES */}
      <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
            {t.v3.rules.brandingSection}
          </h3>
          <p className="text-xs text-secondary" style={{ margin: '4px 0 0' }}>
            {t.v3.rules.brandingHint}
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
          {(['narxoz', 'curius'] as BrandingTemplate[]).map((tpl) => {
            const isSelected = currentTemplate === tpl
            const cfg = getBrandingConfig(tpl, language)
            return (
              <button
                key={tpl}
                type="button"
                onClick={() => handleSelectTemplate(tpl)}
                data-testid={`template-option-${tpl}`}
                className="card"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  padding: '16px',
                  border: isSelected ? `2px solid ${cfg.accentHex}` : '1px solid var(--border-color)',
                  backgroundColor: isSelected ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                }}
              >
                <img
                  src={cfg.logoPath}
                  alt={cfg.badgeText}
                  style={{
                    width: '44px',
                    height: '44px',
                    objectFit: 'contain',
                    borderRadius: tpl === 'curius' ? '50%' : '6px',
                    flexShrink: 0,
                  }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text-primary)' }}>
                    {tpl === 'narxoz' ? t.v3.wizard.narxozName : t.v3.wizard.curiusName}
                  </div>
                  <div className="text-xs text-secondary" style={{ marginTop: '3px', lineHeight: 1.45 }}>
                    {tpl === 'narxoz' ? t.v3.wizard.narxozDesc : t.v3.wizard.curiusDesc}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Metadata & Official Rules */}
      <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
          {t.v3.rules.rulesSection}
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          <div>
            <label className="form-label">{t.v3.wizard.tournamentName}</label>
            <input
              className="form-input"
              defaultValue={activeTournament.name}
              onBlur={(e) => e.target.value.trim() && handleFieldUpdate({ name: e.target.value.trim() })}
            />
          </div>
          <div>
            <label className="form-label">{t.v3.wizard.organizer}</label>
            <input
              className="form-input"
              defaultValue={activeTournament.organization}
              onBlur={(e) => handleFieldUpdate({ organization: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label">{t.v3.wizard.venue}</label>
            <input
              className="form-input"
              defaultValue={activeTournament.venue}
              onBlur={(e) => handleFieldUpdate({ venue: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label">{t.v3.wizard.date}</label>
            <input
              type="date"
              className="form-input"
              defaultValue={activeTournament.date}
              onBlur={(e) => handleFieldUpdate({ date: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label">{t.v3.wizard.chiefArbiter}</label>
            <input
              className="form-input"
              defaultValue={activeTournament.arbiter}
              onBlur={(e) => handleFieldUpdate({ arbiter: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label">{t.v3.wizard.timeControl}</label>
            <input
              className="form-input"
              defaultValue={activeTournament.regulations?.timeControl?.label || '10 minutes per player (no increment)'}
              onBlur={(e) =>
                handleFieldUpdate({
                  regulations: {
                    ...activeTournament.regulations,
                    prohibitRepeatEncounters: activeTournament.regulations?.prohibitRepeatEncounters ?? true,
                    schedule: activeTournament.regulations?.schedule || [],
                    registration: activeTournament.regulations?.registration || {
                      mode: 'manual',
                      locked: false,
                      allowManualOverrideAfterDeadline: true,
                    },
                    categories: activeTournament.regulations?.categories || {
                      separateMenAndWomen: true,
                      minFemaleParticipantsForPrizes: 3,
                      divisionMode: 'combined_with_category_prizes',
                    },
                    announcements: activeTournament.regulations?.announcements || [],
                    timeControl: {
                      initialMinutes: activeTournament.regulations?.timeControl?.initialMinutes ?? 10,
                      incrementSeconds: activeTournament.regulations?.timeControl?.incrementSeconds ?? 0,
                      label: e.target.value,
                      rulesStandard: activeTournament.regulations?.timeControl?.rulesStandard || 'FIDE Blitz Rules',
                    },
                  },
                })
              }
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px', marginTop: '6px' }}>
          <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-color)' }}>
            <div className="text-xs text-tertiary font-semibold">{t.v3.rules.scoringSystem}</div>
            <div className="text-sm font-semibold mt-xs" style={{ color: 'var(--text-primary)' }}>
              {t.v3.rules.winDrawLoss}
            </div>
          </div>
          <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-color)' }}>
            <div className="text-xs text-tertiary font-semibold">{t.v3.wizard.tiebreakOrder}</div>
            <div className="text-sm font-semibold mt-xs" style={{ color: 'var(--text-primary)' }}>
              {tiebreaks.map((tb, idx) => `${idx + 1}. ${tb}`).join(' → ')}
            </div>
          </div>
        </div>

        <p className="text-xs text-tertiary" style={{ margin: 0 }}>
          {t.v3.rules.sevillaNotice}
        </p>
      </div>
    </div>
  )
}
