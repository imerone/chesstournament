import { Trophy } from 'lucide-react'
import { useAppStore } from '../../stores/appStore'
import { getCurrentTranslations } from '../../i18n'

export default function TournamentSelector() {
  const tournaments = useAppStore((state) => state.tournaments)
  const selectedTournamentId = useAppStore((state) => state.selectedTournamentId)
  const selectTournament = useAppStore((state) => state.selectTournament)
  const t = getCurrentTranslations()

  if (tournaments.length === 0) {
    return null
  }

  return (
    <div className="tournament-selector">
      <Trophy size={18} />
      <select
        value={selectedTournamentId || ''}
        onChange={(e) => {
          const value = e.target.value
          if (value) selectTournament(value)
        }}
        className="tournament-select"
      >
        <option value="">{t.tournament.noTournaments}</option>
        {tournaments.map((tournament) => (
          <option key={tournament.id} value={tournament.id}>
            {tournament.name}
          </option>
        ))}
      </select>
    </div>
  )
}
