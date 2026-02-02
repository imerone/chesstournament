// ============================================================================
// ОСНОВНЫЕ ТИПЫ ДАННЫХ — Narxoz Chess
// ============================================================================

// Game result types (only 3 options)
export type GameResult =
  | '1-0'      // White wins - Победа белых
  | '0-1'      // Black wins - Победа чёрных
  | '0.5-0.5'  // Draw - Ничья

// ============================================================================
// TOURNAMENT
// ============================================================================

export interface Tournament {
  id: string
  name: string
  description?: string
  venue: string
  arbiter: string
  organization: string
  date: string  // Single date field instead of startDate/endDate
  rankingMode: 'points' | 'wins' // Setting for standings calculation
  colorMode: 'alternating' | 'fixed' // Color pairing mode
  teamIds: string[]           // References to global teams participating
  rounds: Round[]
  currentRoundIndex: number   // 0-indexed - for navigation in main window
  liveRoundIndex: number      // 0-indexed - which round to show in live windows
  blackHandicapEnabled?: boolean
  blackHandicapValue?: number
  createdAt: string
  updatedAt: string
}

export interface TournamentInput {
  name: string
  description?: string
  venue: string
  arbiter: string
  organization: string
  date: string  // Single date field
  rankingMode: 'points' | 'wins'
  colorMode: 'alternating' | 'fixed'
  teamIds: string[]           // Select existing teams
  blackHandicapEnabled?: boolean
  blackHandicapValue?: number
}

// ============================================================================
// TEAM
// ============================================================================

export interface Team {
  id: string
  name: string
  code: string // Short code, e.g., "АЛФ" for "Альфа"
  createdAt: string
}

export interface TeamInput {
  name: string
  code: string
}

// ============================================================================
// PLAYER
// ============================================================================

export interface Player {
  id: string
  teamId: string
  name: string
  deskNumber: number // IMMUTABLE - assigned at registration, 1-indexed
  createdAt: string
}

export interface PlayerInput {
  teamId: string
  name: string
  deskNumber: number
}

// ============================================================================
// GAME (Individual board game within a match)
// ============================================================================

export interface Game {
  id: string
  matchId: string
  deskNumber: number
  whitePlayerId: string
  blackPlayerId: string
  result: GameResult | null
}

// ============================================================================
// MATCH (Team vs Team encounter)
// ============================================================================

export interface Match {
  id: string
  roundId: string
  homeTeamId: string
  awayTeamId: string | null // null = BYE
  games: Game[]
}

// ============================================================================
// ROUND
// ============================================================================

export interface Round {
  id: string
  roundNumber: number
  startTime: string | null
  isLocked: boolean
  matches: Match[]
}

// ============================================================================
// COLOR COMPENSATION (Automatic based on points equality)
// ============================================================================

export interface ColorCompensationContext {
  teamId: string
  whiteCount: number
  blackCount: number
  lastColor: PlayerColor | null
}

export type StandingsMode = 'all' | 'locked'

// ============================================================================
// STANDINGS (Calculated)
// ============================================================================

export interface TeamStanding {
  teamId: string
  teamName: string
  teamCode: string
  rank: number
  played: number         // Games played
  points: number         // Points (Win=1, Draw=0.5)
  totalWins: number      // Total wins
  draws: number          // Total draws
  losses: number         // Total losses
  tbDesk: number         // Tiebreaker: Weighted Desk Points
  tbBlack: number        // Tiebreaker: Black Color Bonus
}

export interface PlayerStanding {
  playerId: string
  playerName: string
  teamId: string
  teamName: string
  deskNumber: number
  rank: number
  played: number
  won: number
  drawn: number
  lost: number
  totalPoints: number          // With BH if enabled
  pointsWithoutBH: number      // Pure game points
  blackHandicapEarned: number  // BH points earned
  gamesAsWhite: number
  gamesAsBlack: number
  tbDesk: number         // Tiebreaker: Weighted Desk Points
  tbBlack: number        // Tiebreaker: Black Color Bonus
}

export interface DeskStandings {
  deskNumber: number
  standings: PlayerStanding[]
}

// ============================================================================
// APPLICATION STATE
// ============================================================================

export interface AppState {
  // Global entities (independent of tournaments)
  teams: Team[]
  players: Player[]

  // Tournament management
  tournaments: Tournament[]
  selectedTournamentId: string | null

  // UI state
  theme: 'light' | 'dark'
  language: 'en' | 'kz' | 'ru'
  sidebarCollapsed: boolean
}

// Legacy type for backward compatibility during migration
export interface TournamentState {
  tournament: Tournament | null
  teams: Team[]
  players: Player[]
  rounds: Round[]
  currentRoundIndex: number
}

// ============================================================================
// ROUND GENERATION TYPES
// ============================================================================

export interface TeamPairing {
  homeTeamId: string
  awayTeamId: string | null // null = BYE
}

export interface RoundPairing {
  roundNumber: number
  pairings: TeamPairing[]
}

// ============================================================================
// EXPORT/IMPORT
// ============================================================================

export interface TournamentExport {
  exportVersion: string
  exportDate: string
  state: TournamentState
}

// ============================================================================
// HELPER TYPES
// ============================================================================

export type PlayerColor = 'white' | 'black'

export interface GameWithPlayers extends Game {
  whitePlayer: Player
  blackPlayer: Player
}

export interface MatchWithTeams extends Match {
  homeTeam: Team
  awayTeam: Team | null
  gamesWithPlayers: GameWithPlayers[]
}

export interface RoundWithDetails extends Round {
  matchesWithTeams: MatchWithTeams[]
}
