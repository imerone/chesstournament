// ============================================================================
// CORE DATA TYPES — Curius v3.0
// ============================================================================

// Game result types:
// - Over-the-board: '1-0', '0-1', '0.5-0.5'
// - Technical/Forfeit: '1-0F' (Black forfeits), '0-1F' (White forfeits), '0-0F' (Double forfeit)
// - Non-played / special: 'BYE', 'UNPLAYED', 'DISPUTED'
// - null = Pending (not yet played or entered)
export type GameResult =
  | '1-0'      // White wins
  | '0-1'      // Black wins
  | '0.5-0.5'  // Draw
  | '1-0F'     // White wins by Black forfeit (+/-)
  | '0-1F'     // Black wins by White forfeit (-/+)
  | '0-0F'     // Double forfeit (0-0)
  | 'BYE'      // Full/configured point bye
  | 'UNPLAYED' // Game not played (0 pts, distinct from draw or double forfeit)
  | 'DISPUTED' // Result under arbiter review

export interface ResultCorrectionEntry {
  id: string
  previousResult: GameResult | null
  newResult: GameResult | null
  changedBy: string
  changedAt: string
  reason?: string
}

// ============================================================================
// TOURNAMENT TYPE, FORMAT & LIFECYCLE
// ============================================================================

export type TournamentType = 'individual' | 'team'
export type BrandingTemplate = 'narxoz' | 'curius'
export type TournamentFormat = 'round_robin' | 'swiss' | 'knockout' | 'custom'
export type TournamentStatus = 'draft' | 'ready' | 'running' | 'paused' | 'completed'

export type RoundStatus =
  | 'draft'
  | 'generated'
  | 'published'
  | 'in_progress'
  | 'paused'
  | 'completed'

// ============================================================================
// SCHEDULE, REGULATIONS & PRESETS
// ============================================================================

export interface ScheduleEvent {
  id: string
  title: string
  startTime: string // HH:mm
  endTime: string   // HH:mm
  description?: string
}

export interface ScheduleConflict {
  eventAId: string
  eventBId: string
  eventATitle: string
  eventBTitle: string
  message: string
  severity: 'warning' | 'error'
}

export interface TimeControlConfig {
  initialMinutes: number
  incrementSeconds: number
  label: string         // e.g., "10+0 Blitz"
  rulesStandard: string // e.g., "FIDE Blitz Rules"
}

export interface CategoryRulesConfig {
  separateMenAndWomen: boolean
  minFemaleParticipantsForPrizes: number // e.g., 3
  divisionMode: 'combined_with_category_prizes' | 'separate_sections'
  eligibilityRule?: string               // e.g., "Current first-year university students"
  eligibleAcademicYears?: number[]       // e.g., [1]
}

export interface RegistrationConfig {
  mode: 'online_form' | 'manual' | 'hybrid'
  opensAt?: string
  deadline?: string // ISO datetime string, e.g., "2026-11-27T12:00:00"
  locked: boolean
  allowManualOverrideAfterDeadline: boolean
}

export interface TournamentRegulations {
  presetId?: string
  timeControl?: TimeControlConfig
  noShowThresholdMinutes?: number
  officialPairingSoftware?: string // e.g., "Sevilla" (informational / import target)
  prohibitRepeatEncounters: boolean
  schedule: ScheduleEvent[]
  registration: RegistrationConfig
  categories: CategoryRulesConfig
  announcements: string[]
}

export interface TournamentPreset {
  id: string
  name: string
  description: string
  isBuiltIn: boolean
  tournamentType: TournamentType
  format: TournamentFormat
  defaults: Partial<TournamentInput>
}

// ============================================================================
// SWISS TOURNAMENT TYPES
// ============================================================================

export type SwissTiebreak =
  | 'buchholz_cut1'
  | 'buchholz'
  | 'wins'
  | 'direct_encounter'
  | 'drawing_of_lots'
  | 'median_buchholz'
  | 'sonneborn_berger'
  | 'cumulative'

export interface DrawingOfLotsDecision {
  id: string
  groupScore: number
  tiedEntityIds: string[]
  orderedEntityIds: string[]
  recordedBy: string
  recordedAt: string
  note?: string
}

export interface SwissConfig {
  rounds: number
  double?: boolean
  points: { win: number; draw: number; loss: number }
  pairingMethod: 'dutch'
  avoidRematches: boolean
  colorBalance: boolean
  maxConsecutiveSameColor?: number // default 2
  unplayedBuchholzMode?: 'fide_virtual' | 'actual_points' // default 'fide_virtual'
  byeHandling: {
    enabled: boolean
    points: number
    maxByesPerTeam: number
  }
  tiebreakOrder: SwissTiebreak[]
  drawingOfLots?: DrawingOfLotsDecision[]
}

// ============================================================================
// ROUND ROBIN CONFIG
// ============================================================================

export interface RoundRobinConfig {
  cycles: 1 | 2
}

// ============================================================================
// KNOCKOUT CONFIG
// ============================================================================

export interface KnockoutConfig {
  doubleElim: boolean
  bracketReset: boolean
  seeding: 'order' | 'random'
  seed?: number
}

// ============================================================================
// CUSTOM CONFIG
// ============================================================================

export interface RoundDefinition {
  pairings: { homeTeamId: string; awayTeamId: string | null }[]
}

export interface CustomConfig {
  roundDefinitions: RoundDefinition[]
}

// ============================================================================
// BRACKET DATA (Knockout state tracking)
// ============================================================================

export interface BracketSlot {
  matchId: string
  sourceMatchId: string
  side: 'home' | 'away'
}

export interface BracketData {
  type: 'single' | 'double'
  slots: BracketSlot[]
  winnersRoundCount: number
  losersRoundCount: number
  grandFinalMatchId?: string
  resetMatchId?: string
  eliminatedTeams: string[]
}

// ============================================================================
// PAIRING WARNINGS & AUDIT LOG
// ============================================================================

export interface PairingWarning {
  severity: 'info' | 'warning' | 'error'
  code: string
  message: string
  details?: Record<string, unknown>
}

export type UserRole = 'admin' | 'arbiter' | 'user'

export interface AuditLogEntry {
  id: string
  tournamentId?: string
  timestamp: string
  userId: string
  userName: string
  userRole: string
  action: string
  entityType:
    | 'tournament'
    | 'participant'
    | 'team'
    | 'round'
    | 'pairing'
    | 'game_result'
    | 'tiebreak'
    | 'auth'
    | 'import_export'
  entityId?: string
  previousValue?: unknown
  newValue?: unknown
  reason?: string
}

// ============================================================================
// PARTICIPANT (v3.0 Enhanced Registration Entity)
// ============================================================================

export type GenderCategory = 'male' | 'female' | 'other' | 'unspecified'
export type RegistrationStatus = 'registered' | 'waitlist' | 'withdrawn' | 'disqualified'
export type EligibilityStatus = 'pending' | 'verified' | 'ineligible'

export interface Participant {
  id: string
  publicCode?: string // Short non-sequential public identifier (e.g., XYZ789)
  fullName: string
  studentId?: string
  university?: string
  faculty?: string
  academicYear?: number | string // e.g., 1 for first-year student
  gender: GenderCategory         // Explicit field — NEVER inferred from names
  fideId?: string
  rating?: number
  email?: string
  phone?: string
  // Optional team linkage (keeps v2 team compatibility)
  teamId?: string
  deskNumber?: number
  // Registration & tournament participation workflow
  registeredAt: string
  registrationSource?: 'manual' | 'csv_import' | 'xlsx_import' | 'google_forms'
  registrationStatus: RegistrationStatus
  eligibilityStatus: EligibilityStatus
  eligibilityNote?: string
  checkedIn: boolean
  checkedInAt?: string
  withdrawnAt?: string
  withdrawnRound?: number
  withdrawnReason?: string
  lateRegistrationOverride?: boolean
  createdAt: string
  updatedAt: string
}

export type ParticipantInput = Omit<Participant, 'id' | 'createdAt' | 'updatedAt' | 'registeredAt'> & {
  registeredAt?: string
}

// ============================================================================
// TOURNAMENT
// ============================================================================

export interface Tournament {
  id: string
  ownerUserId?: string // Owning user ID (strict tenant isolation)
  publicCode?: string // Short non-sequential public identifier (e.g., ABC123)
  name: string
  description?: string
  venue: string
  arbiter: string
  organization: string
  date: string
  tournamentType?: TournamentType // Defaults to 'team' for v2 compatibility
  brandingTemplate?: BrandingTemplate // 'narxoz' institutional vs 'curius' application
  format: TournamentFormat
  status: TournamentStatus
  rankingMode: 'points' | 'wins'
  colorMode: 'alternating' | 'fixed'
  language?: 'en' | 'kz' | 'ru'
  teamIds: string[]
  withdrawnTeamIds?: string[] // Teams withdrawn mid-tournament (excluded from future pairings, history preserved)
  participantIds?: string[] // Used by individual tournaments (or roster tracking)
  rounds: Round[]
  currentRoundIndex: number
  liveRoundIndex: number
  swiss?: SwissConfig
  roundRobinConfig?: RoundRobinConfig
  knockoutConfig?: KnockoutConfig
  customConfig?: CustomConfig
  bracketData?: BracketData
  regulations?: TournamentRegulations
  preLaunchOverride?: {
    overriddenBy: string
    overriddenAt: string
    reason: string
    warningsAtLaunch: string[]
  }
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
  date: string
  tournamentType?: TournamentType
  brandingTemplate?: BrandingTemplate
  format?: TournamentFormat
  rankingMode: 'points' | 'wins'
  colorMode: 'alternating' | 'fixed'
  language?: 'en' | 'kz' | 'ru'
  teamIds: string[]
  participantIds?: string[]
  swiss?: SwissConfig
  roundRobinConfig?: RoundRobinConfig
  knockoutConfig?: KnockoutConfig
  customConfig?: CustomConfig
  regulations?: TournamentRegulations
  blackHandicapEnabled?: boolean
  blackHandicapValue?: number
}

// ============================================================================
// TEAM (Preserved for v2 compatibility & Team Tournaments)
// ============================================================================

export interface Team {
  id: string
  publicCode?: string
  name: string
  code: string
  rating?: number
  withdrawn?: boolean
  withdrawnRound?: number
  createdAt: string
}

export interface TeamInput {
  name: string
  code: string
  rating?: number
}

// ============================================================================
// PLAYER (Preserved for v2 compatibility & Team Board Rosters)
// ============================================================================

export interface Player {
  id: string
  publicCode?: string
  teamId: string
  name: string
  deskNumber: number // 1-indexed board number for team matches
  rating?: number
  gender?: GenderCategory
  createdAt: string
}

export interface PlayerInput {
  teamId: string
  name: string
  deskNumber: number
  rating?: number
  gender?: GenderCategory
}

// ============================================================================
// GAME (Individual board game within a match or individual pairing)
// ============================================================================

export interface Game {
  id: string
  matchId: string
  deskNumber: number
  whitePlayerId: string
  blackPlayerId: string
  result: GameResult | null
  enteredBy?: string
  enteredAt?: string
  verified?: boolean
  verifiedBy?: string
  verifiedAt?: string
  arbiterNote?: string
  correctionHistory?: ResultCorrectionEntry[]
}

// ============================================================================
// MATCH (Team vs Team OR Individual vs Individual encounter)
// ============================================================================

export interface Match {
  id: string
  roundId: string
  homeTeamId: string        // In individual mode: whiteParticipantId (or byeParticipantId)
  awayTeamId: string | null // In individual mode: blackParticipantId, or null = BYE / unresolved
  games: Game[]
  matchType?: TournamentType
  boardNumber?: number
  arbiterNote?: string
  bracketStage?: 'winners' | 'losers' | 'grand_final' | 'reset'
  bracketPosition?: number
  sourceMatchIds?: string[]
}

// ============================================================================
// ROUND
// ============================================================================

export interface Round {
  id: string
  roundNumber: number
  status?: RoundStatus
  startTime: string | null
  publishedAt?: string | null
  completedAt?: string | null
  isLocked: boolean
  matches: Match[]
  pairingWarnings?: PairingWarning[]
  pairingAuditNote?: string
  manualOverridesCount?: number
  bracketStage?: 'winners' | 'losers' | 'grand_final' | 'reset'
}

// ============================================================================
// COLOR COMPENSATION & STANDINGS MODE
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
  played: number
  points: number
  totalWins: number
  draws: number
  losses: number
  matchWins: number
  matchDraws: number
  matchLosses: number
  tbDesk: number
  tbBlack: number
  buchholz?: number
  buchholzCut1?: number
  medianBuchholz?: number
  sonnebornBerger?: number
  cumulative?: number
  eliminatedInRound?: number
  bracketPosition?: string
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
  totalPoints: number
  pointsWithoutBH: number
  blackHandicapEarned: number
  gamesAsWhite: number
  gamesAsBlack: number
  tbDesk: number
  tbBlack: number
}

export interface DeskStandings {
  deskNumber: number
  standings: PlayerStanding[]
}

// Individual Tournament Standing (v3.0)
export interface OpponentTiebreakDetail {
  roundNumber: number
  opponentId: string | null
  opponentName: string
  color: 'W' | 'B' | 'BYE'
  result: GameResult | null
  playerPointsEarned: number
  opponentRawScore: number
  opponentBuchholzScore: number // Adjusted under FIDE virtual or actual mode
  isUnplayedOrBye: boolean
  isForfeit: boolean
  droppedInCut1?: boolean
}

export interface IndividualStanding {
  participantId: string
  fullName: string
  gender: GenderCategory
  rating?: number
  university?: string
  faculty?: string
  academicYear?: number | string
  registrationStatus: RegistrationStatus
  rank: number
  tiedRankLabel: string // e.g., "1", "2-3" when tied before lots
  points: number
  played: number        // Actual over-the-board + forfeit games counted as rounds
  overTheBoardPlayed: number
  wins: number
  draws: number
  losses: number
  forfeitWins: number
  forfeitLosses: number
  doubleForfeits: number
  byes: number
  unplayed: number
  buchholzCut1: number
  buchholz: number
  directEncounterScore: number | null // Points within tied group if applicable
  directEncounterApplied: boolean
  drawingOfLotsRank?: number | null
  isProvisional: boolean
  tiebreakBreakdown: OpponentTiebreakDetail[]
}

// ============================================================================
// APPLICATION STATE
// ============================================================================

export interface AppState {
  teams: Team[]
  players: Player[]
  tournaments: Tournament[]
  selectedTournamentId: string | null
  theme: 'light' | 'dark'
  language: 'en' | 'kz' | 'ru'
  sidebarCollapsed: boolean
}

export interface TournamentState {
  tournament: Tournament | null
  teams: Team[]
  players: Player[]
  rounds: Round[]
  currentRoundIndex: number
}

// ============================================================================
// ROUND GENERATION & EXPORT TYPES
// ============================================================================

export interface TeamPairing {
  homeTeamId: string
  awayTeamId: string | null
}

export interface RoundPairing {
  roundNumber: number
  pairings: TeamPairing[]
}

export interface TournamentExport {
  exportVersion: string
  exportDate: string
  state: TournamentState
}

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
