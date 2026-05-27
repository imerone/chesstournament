// ============================================================================
// ОСНОВНЫЕ ТИПЫ ДАННЫХ — Curius
// ============================================================================

// Game result types (only 3 options)
export type GameResult =
  | '1-0'      // White wins - Победа белых
  | '0-1'      // Black wins - Победа чёрных
  | '0.5-0.5'  // Draw - Ничья

// ============================================================================
// TOURNAMENT FORMAT
// ============================================================================

export type TournamentFormat = 'round_robin' | 'swiss' | 'knockout' | 'custom'

// Tournament lifecycle states
export type TournamentStatus = 'draft' | 'ready' | 'running' | 'completed'

// ============================================================================
// SWISS TOURNAMENT TYPES
// ============================================================================

export type SwissTiebreak =
  | 'buchholz'
  | 'buchholz_cut1'
  | 'median_buchholz'
  | 'sonneborn_berger'
  | 'cumulative'
  | 'direct_encounter'
  | 'wins'

export interface SwissConfig {
  rounds: number                 // default = ceil(log2(numTeams)) but user can change
  double?: boolean               // "double swiss": totalRounds = rounds * 2
  points: { win: number; draw: number; loss: number } // default 1, 0.5, 0
  pairingMethod: 'dutch'         // implement simplified Dutch/score-group pairing
  avoidRematches: boolean        // default true
  colorBalance: boolean          // default true (home/away if relevant)
  byeHandling: {
    enabled: boolean             // true if odd number of teams
    points: number               // default = 1 (full point bye)
    maxByesPerTeam: number       // default 1
  }
  tiebreakOrder: SwissTiebreak[] // default: ["buchholz", "sonneborn_berger", "wins"]
}

// ============================================================================
// ROUND ROBIN CONFIG
// ============================================================================

export interface RoundRobinConfig {
  cycles: 1 | 2  // 1 = single RR, 2 = double RR (swap home/away in cycle 2)
}

// ============================================================================
// KNOCKOUT CONFIG
// ============================================================================

export interface KnockoutConfig {
  doubleElim: boolean          // false = single elimination, true = double elimination
  bracketReset: boolean        // if true, grand final can have bracket reset (double elim only)
  seeding: 'order' | 'random'  // 'order' = seed by team index, 'random' = seeded via seed value
  seed?: number                // optional deterministic seed for random seeding
}

// ============================================================================
// CUSTOM CONFIG
// ============================================================================

export interface RoundDefinition {
  pairings: { homeTeamId: string; awayTeamId: string | null }[] // null = BYE
}

export interface CustomConfig {
  roundDefinitions: RoundDefinition[]
}

// ============================================================================
// BRACKET DATA (Knockout state tracking)
// ============================================================================

export interface BracketSlot {
  matchId: string           // The match this slot belongs to
  sourceMatchId: string     // The match whose winner fills this slot
  side: 'home' | 'away'    // Which side of the target match gets filled
}

export interface BracketData {
  type: 'single' | 'double'
  slots: BracketSlot[]          // Advancement mapping
  winnersRoundCount: number     // Number of rounds in winners bracket
  losersRoundCount: number      // Number of rounds in losers bracket (0 for single elim)
  grandFinalMatchId?: string    // Match ID of grand final (double elim)
  resetMatchId?: string         // Match ID of bracket reset match (double elim + bracketReset)
  eliminatedTeams: string[]     // Team IDs that have been eliminated
}

// ============================================================================
// PAIRING WARNINGS
// ============================================================================

export interface PairingWarning {
  severity: 'info' | 'warning' | 'error'
  code: string
  message: string
  details?: Record<string, unknown>
}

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
  format: TournamentFormat       // Tournament format
  status: TournamentStatus       // Lifecycle state: draft → ready → running → completed
  rankingMode: 'points' | 'wins' // Setting for standings calculation
  colorMode: 'alternating' | 'fixed' // Color pairing mode
  teamIds: string[]              // References to global teams participating
  rounds: Round[]
  currentRoundIndex: number      // 0-indexed - for navigation in main window
  liveRoundIndex: number         // 0-indexed - which round to show in live windows
  // Format-specific configurations (only one should be set based on format)
  swiss?: SwissConfig
  roundRobinConfig?: RoundRobinConfig
  knockoutConfig?: KnockoutConfig
  customConfig?: CustomConfig
  bracketData?: BracketData      // Knockout bracket state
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
  format?: TournamentFormat      // Tournament format (defaults to round_robin)
  rankingMode: 'points' | 'wins'
  colorMode: 'alternating' | 'fixed'
  teamIds: string[]              // Select existing teams
  swiss?: SwissConfig            // Swiss-specific configuration
  roundRobinConfig?: RoundRobinConfig
  knockoutConfig?: KnockoutConfig
  customConfig?: CustomConfig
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
  rating?: number // Optional rating for seeding
  createdAt: string
}

export interface TeamInput {
  name: string
  code: string
  rating?: number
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
  awayTeamId: string | null // null = BYE or unresolved bracket slot
  games: Game[]
  // Knockout bracket metadata (optional)
  bracketStage?: 'winners' | 'losers' | 'grand_final' | 'reset'
  bracketPosition?: number       // Seed position within bracket round
  sourceMatchIds?: string[]      // Match IDs whose winners feed into this match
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
  // Knockout bracket metadata (optional)
  bracketStage?: 'winners' | 'losers' | 'grand_final' | 'reset'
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
  played: number         // Games played (board-level)
  points: number         // Points (Win=1, Draw=0.5)
  totalWins: number      // Total board wins (player-level)
  draws: number          // Total board draws (player-level)
  losses: number         // Total board losses (player-level)
  matchWins: number      // Match-level wins
  matchDraws: number     // Match-level draws
  matchLosses: number    // Match-level losses
  tbDesk: number         // Tiebreaker: Weighted Desk Points
  tbBlack: number        // Tiebreaker: Black Color Bonus
  // Swiss-specific tiebreakers (optional, only for Swiss format)
  buchholz?: number
  buchholzCut1?: number
  medianBuchholz?: number
  sonnebornBerger?: number
  cumulative?: number
  // Knockout-specific (optional)
  eliminatedInRound?: number     // Round number when eliminated (knockout)
  bracketPosition?: string       // e.g., 'winner', 'finalist', 'semifinalist'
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
