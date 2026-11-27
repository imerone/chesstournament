import { useTranslation } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import RoundRobinRounds from './rounds/RoundRobinRounds'
import SwissRounds from './rounds/SwissRounds'
import KnockoutRounds from './rounds/KnockoutRounds'
import CustomRounds from './rounds/CustomRounds'
import IndividualRounds from './rounds/IndividualRounds'

export default function TournamentRounds() {
  const { t } = useTranslation()
  const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())

  if (!activeTournament) {
    return (
      <div className="empty-state">
        <h3>{t.tournament.noTournament}</h3>
        <p>{t.tournament.createFirst}</p>
      </div>
    )
  }

  if (activeTournament.tournamentType === 'individual') {
    return <IndividualRounds />
  }

  switch (activeTournament.format) {
    case 'swiss':
      return <SwissRounds />
    case 'knockout':
      return <KnockoutRounds />
    case 'custom':
      return <CustomRounds />
    case 'round_robin':
    default:
      return <RoundRobinRounds />
  }
}
