import React, { useMemo, useRef, useState } from 'react'
import { ChevronRight, Crosshair, Search, Trophy, X } from 'lucide-react'
import { filterSpectatorPlayers, type PublicPlayerProfile, type PublicRankingCriterionId } from '../../lib/spectatorDisplay'
import { formatCriterionValue, getCriterionLabel, type SpectatorTranslations } from './spectatorHelpers'

interface StandingsLeaderboardViewProps {
  players: PublicPlayerProfile[]
  rankingCriteria: PublicRankingCriterionId[]
  selectedPlayerCode: string | null
  categoriesEnabled: boolean
  accentHex: string
  sp: SpectatorTranslations
  onSelectPlayer: (playerCode: string) => void
}

/**
 * Dedicated searchable standings view with category filters, highlighted current player,
 * "Find my position" scroll-to-player action, and mobile-optimized cards/rows.
 */
export const StandingsLeaderboardView: React.FC<StandingsLeaderboardViewProps> = ({
  players,
  rankingCriteria,
  selectedPlayerCode,
  categoriesEnabled,
  accentHex,
  sp,
  onSelectPlayer,
}) => {
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState<'all' | 'male' | 'female'>('all')
  const [pulseSelected, setPulseSelected] = useState(false)
  const selectedRowRef = useRef<HTMLButtonElement | null>(null)

  const secondaryTb = rankingCriteria[1]
  const tertiaryTb = rankingCriteria[2]

  const filtered = useMemo(() => {
    const byCategory =
      catFilter === 'all' ? players : players.filter((p) => p.gender === catFilter)
    return filterSpectatorPlayers(byCategory, search)
  }, [players, catFilter, search])

  const hasSelectedInFilter = Boolean(
    selectedPlayerCode && filtered.some((p) => p.playerCode === selectedPlayerCode)
  )

  const handleFindMyPosition = () => {
    if (!selectedPlayerCode) return
    if (!hasSelectedInFilter) {
      setSearch('')
      setCatFilter('all')
    }
    setPulseSelected(true)
    window.setTimeout(() => {
      selectedRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 60)
    window.setTimeout(() => setPulseSelected(false), 1600)
  }

  return (
    <section className="sp-card" data-testid="spectator-standings-view" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <h2 className="sp-section-title">
          <Trophy size={16} style={{ color: accentHex }} />
          {sp.standingsTitle} ({filtered.length})
        </h2>

        {selectedPlayerCode && (
          <button
            type="button"
            onClick={handleFindMyPosition}
            className="btn btn-secondary btn-sm"
            data-testid="find-my-position-btn"
            style={{ minHeight: '38px' }}
          >
            <Crosshair size={14} style={{ color: accentHex }} />
            {sp.findMyPosition}
          </button>
        )}
      </div>

      {/* Filters + Search */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div className="sp-search-wrap">
          <Search size={16} style={{ position: 'absolute', left: '14px', color: 'var(--text-tertiary)', pointerEvents: 'none' }} />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={sp.standingsSearchPlaceholder}
            aria-label={sp.standingsSearchPlaceholder}
            data-testid="standings-search-input"
            className="sp-search-input"
            style={{ minHeight: '44px', fontSize: '14px' }}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label={sp.clearSearch}
              style={{
                position: 'absolute',
                right: '10px',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-tertiary)',
                cursor: 'pointer',
                padding: '6px',
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        {categoriesEnabled && (
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {(['all', 'male', 'female'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`btn btn-sm ${catFilter === cat ? 'btn-primary' : 'btn-secondary'}`}
                style={catFilter === cat ? { backgroundColor: accentHex, borderColor: accentHex } : undefined}
              >
                {cat === 'all' ? sp.categoryAll : cat === 'male' ? sp.categoryMen : sp.categoryWomen}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Compact Leaderboard Rows (Mobile-First Cards, Zero Horizontal Scroll) */}
      {filtered.length === 0 ? (
        <div style={{ padding: '24px 8px', textAlign: 'center', fontSize: '13px', color: 'var(--text-secondary)' }}>
          {players.length === 0 ? sp.noStandingsYet : sp.noMatchingPlayers}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {filtered.map((pl) => {
            const isSelected = pl.playerCode === selectedPlayerCode
            const tb1 = secondaryTb
              ? pl.positionExplanation?.criteriaValues.find((c) => c.criterion === secondaryTb)
              : undefined
            const tb2 = tertiaryTb
              ? pl.positionExplanation?.criteriaValues.find((c) => c.criterion === tertiaryTb)
              : undefined

            return (
              <button
                key={pl.playerCode}
                ref={isSelected ? selectedRowRef : undefined}
                type="button"
                onClick={() => onSelectPlayer(pl.playerCode)}
                data-testid={`standings-row-${pl.playerCode}`}
                className="sp-player-result-btn"
                style={{
                  border: `1.5px solid ${isSelected ? accentHex : 'var(--border-color)'}`,
                  backgroundColor: isSelected ? 'var(--brand-violet-subtle)' : 'var(--bg-surface)',
                  boxShadow: pulseSelected && isSelected ? `0 0 0 3px ${accentHex}44` : undefined,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                  <span
                    className="sp-tabular"
                    style={{
                      minWidth: '34px',
                      height: '30px',
                      borderRadius: '8px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '12px',
                      fontWeight: 800,
                      backgroundColor: isSelected
                        ? accentHex
                        : pl.rank <= 3
                          ? 'var(--brand-violet-subtle)'
                          : 'var(--bg-elevated)',
                      color: isSelected ? '#ffffff' : pl.rank <= 3 ? accentHex : 'var(--text-primary)',
                      flexShrink: 0,
                    }}
                  >
                    #{pl.rankLabel}
                  </span>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontWeight: isSelected ? 800 : 700,
                        fontSize: '14px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {pl.fullName}
                    </div>
                    <div
                      className="sp-tabular"
                      style={{
                        fontSize: '11px',
                        color: 'var(--text-secondary)',
                        display: 'flex',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>{pl.wins}W-{pl.draws}D-{pl.losses}L</span>
                      {tb1?.available && (
                        <span>
                          {getCriterionLabel(tb1.criterion, sp)}: {formatCriterionValue(tb1.value, tb1.criterion)}
                        </span>
                      )}
                      {tb2?.available && (
                        <span>
                          {getCriterionLabel(tb2.criterion, sp)}: {formatCriterionValue(tb2.value, tb2.criterion)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  <div style={{ textAlign: 'right' }}>
                    <div className="sp-tabular" style={{ fontSize: '16px', fontWeight: 900, color: accentHex }}>
                      {formatCriterionValue(pl.points, 'points')}
                    </div>
                    <div className="sp-tabular" style={{ fontSize: '10px', color: 'var(--text-tertiary)' }}>
                      {pl.performancePct}%
                    </div>
                  </div>
                  <ChevronRight size={15} style={{ color: 'var(--text-tertiary)' }} />
                </div>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
