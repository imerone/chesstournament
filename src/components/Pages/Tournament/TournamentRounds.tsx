import { useWorkspaceStore } from '../../../stores/workspaceStore'
import RoundRobinRounds from './rounds/RoundRobinRounds'
import SwissRounds from './rounds/SwissRounds'
import KnockoutRounds from './rounds/KnockoutRounds'
import CustomRounds from './rounds/CustomRounds'

export default function TournamentRounds() {
    const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())

    if (!activeTournament) {
        return (
            <div className="empty-state">
                <h3>No Active Tournament</h3>
                <p>Please select a tournament first.</p>
            </div>
        )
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
