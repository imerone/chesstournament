// ============================================================================
// TOURNAMENT PRESETS & TEMPLATES — Curius v3.0
// ============================================================================
// Provides built-in configurable presets, including the official regulation for:
//   President's Cup — Narxoz University Chess Tournament 2026
// Plus reusable custom template helpers.
// ============================================================================

import type {
  SwissTiebreak,
  TournamentInput,
  TournamentPreset,
} from '../types'

export const PRESIDENTS_CUP_TIEBREAK_ORDER: SwissTiebreak[] = [
  'buchholz_cut1',
  'buchholz',
  'wins',
  'direct_encounter',
  'drawing_of_lots',
]

export const BUILT_IN_PRESETS: TournamentPreset[] = [
  {
    id: 'presidents_cup_2026',
    name: "President's Cup — Narxoz University Chess Tournament 2026",
    description:
      'Official Narxoz University 7-round Individual Swiss Rapid championship for first-year students with separate Men & Women prize classifications.',
    isBuiltIn: true,
    tournamentType: 'individual',
    format: 'swiss',
    defaults: {
      name: "President's Cup — Narxoz University Chess Tournament 2026",
      description:
        'Official university rapid championship among current first-year students. Winners determined separately among men and women (minimum 3 female participants required for female prizes).',
      date: '2026-11-29',
      venue: 'Narxoz University, Almaty, Zhandosova Street 55, Library, second floor',
      organization: 'School of Basic and Interdisciplinary Programs, Narxoz University',
      arbiter: '',
      tournamentType: 'individual',
      brandingTemplate: 'narxoz',
      format: 'swiss',
      rankingMode: 'points',
      colorMode: 'alternating',
      teamIds: [],
      participantIds: [],
      swiss: {
        rounds: 7,
        double: false,
        points: { win: 1, draw: 0.5, loss: 0 },
        pairingMethod: 'dutch',
        avoidRematches: true,
        colorBalance: true,
        maxConsecutiveSameColor: 2,
        unplayedBuchholzMode: 'fide_virtual',
        byeHandling: {
          enabled: true,
          points: 1,
          maxByesPerTeam: 1,
        },
        tiebreakOrder: [...PRESIDENTS_CUP_TIEBREAK_ORDER],
        drawingOfLots: [],
      },
      regulations: {
        presetId: 'presidents_cup_2026',
        timeControl: {
          initialMinutes: 10,
          incrementSeconds: 0,
          label: '10 minutes per player (no increment)',
          rulesStandard: 'FIDE Rapid Rules',
        },
        noShowThresholdMinutes: 10,
        officialPairingSoftware: 'Sevilla',
        prohibitRepeatEncounters: true,
        schedule: [
          {
            id: 'opening-ceremony',
            title: 'Opening ceremony',
            startTime: '11:00',
            endTime: '11:15',
            description: 'Official opening ceremony in Narxoz Library (2nd floor)',
          },
          {
            id: 'rounds-1-7',
            title: 'Rounds 1–7',
            startTime: '11:15',
            endTime: '14:15',
            description: '7-round Individual Swiss System (10+0 FIDE Rapid)',
          },
          {
            id: 'award-ceremony',
            title: 'Award ceremony and closing',
            startTime: '14:15',
            endTime: '14:45',
            description: 'Prize distribution for Men and Women categories and closing remarks',
          },
        ],
        registration: {
          mode: 'online_form',
          deadline: '2026-11-27T12:00:00',
          locked: false,
          allowManualOverrideAfterDeadline: true,
        },
        categories: {
          separateMenAndWomen: true,
          minFemaleParticipantsForPrizes: 3,
          divisionMode: 'combined_with_category_prizes',
          eligibilityRule: 'Current first-year university students',
          eligibleAcademicYears: [1],
        },
        announcements: [
          'FIDE Rapid Rules apply (10+0 per approved tournament regulations). No-show forfeit threshold: 10 minutes after round start.',
          'Winners are determined separately among men and women (min. 3 women required for female prizes).',
        ],
      },
    },
  },
  {
    id: 'individual_swiss',
    name: 'Individual Swiss',
    description: 'Standard individual Swiss tournament with Dutch score-group pairing and FIDE tiebreaks.',
    isBuiltIn: true,
    tournamentType: 'individual',
    format: 'swiss',
    defaults: {
      tournamentType: 'individual',
      brandingTemplate: 'curius',
      format: 'swiss',
      rankingMode: 'points',
      colorMode: 'alternating',
      teamIds: [],
      participantIds: [],
      swiss: {
        rounds: 5,
        double: false,
        points: { win: 1, draw: 0.5, loss: 0 },
        pairingMethod: 'dutch',
        avoidRematches: true,
        colorBalance: true,
        maxConsecutiveSameColor: 2,
        unplayedBuchholzMode: 'fide_virtual',
        byeHandling: { enabled: true, points: 1, maxByesPerTeam: 1 },
        tiebreakOrder: [...PRESIDENTS_CUP_TIEBREAK_ORDER],
        drawingOfLots: [],
      },
      regulations: {
        presetId: 'individual_swiss',
        timeControl: {
          initialMinutes: 15,
          incrementSeconds: 0,
          label: '15+0 Rapid',
          rulesStandard: 'FIDE Rapid Rules',
        },
        noShowThresholdMinutes: 10,
        prohibitRepeatEncounters: true,
        schedule: [],
        registration: {
          mode: 'hybrid',
          locked: false,
          allowManualOverrideAfterDeadline: true,
        },
        categories: {
          separateMenAndWomen: false,
          minFemaleParticipantsForPrizes: 3,
          divisionMode: 'combined_with_category_prizes',
        },
        announcements: [],
      },
    },
  },
  {
    id: 'team_swiss',
    name: 'Team Swiss',
    description: 'Team vs Team Swiss competition with multi-board matches and score-group pairing.',
    isBuiltIn: true,
    tournamentType: 'team',
    format: 'swiss',
    defaults: {
      tournamentType: 'team',
      format: 'swiss',
      rankingMode: 'points',
      colorMode: 'alternating',
      swiss: {
        rounds: 5,
        double: false,
        points: { win: 1, draw: 0.5, loss: 0 },
        pairingMethod: 'dutch',
        avoidRematches: true,
        colorBalance: true,
        maxConsecutiveSameColor: 2,
        unplayedBuchholzMode: 'fide_virtual',
        byeHandling: { enabled: true, points: 1, maxByesPerTeam: 1 },
        tiebreakOrder: ['buchholz_cut1', 'buchholz', 'wins', 'direct_encounter'],
      },
    },
  },
  {
    id: 'individual_round_robin',
    name: 'Individual Round Robin',
    description: 'All-play-all individual tournament where every participant plays every other participant.',
    isBuiltIn: true,
    tournamentType: 'individual',
    format: 'round_robin',
    defaults: {
      tournamentType: 'individual',
      format: 'round_robin',
      rankingMode: 'points',
      colorMode: 'alternating',
      roundRobinConfig: { cycles: 1 },
      regulations: {
        presetId: 'individual_round_robin',
        timeControl: {
          initialMinutes: 15,
          incrementSeconds: 10,
          label: '15+10 Rapid',
          rulesStandard: 'FIDE Rapid Rules',
        },
        noShowThresholdMinutes: 10,
        prohibitRepeatEncounters: true,
        schedule: [],
        registration: { mode: 'manual', locked: false, allowManualOverrideAfterDeadline: true },
        categories: {
          separateMenAndWomen: false,
          minFemaleParticipantsForPrizes: 3,
          divisionMode: 'combined_with_category_prizes',
        },
        announcements: [],
      },
    },
  },
  {
    id: 'team_round_robin',
    name: 'Team Round Robin',
    description: 'Classic Berger team round-robin (single or double cycle) with multi-board matches.',
    isBuiltIn: true,
    tournamentType: 'team',
    format: 'round_robin',
    defaults: {
      tournamentType: 'team',
      format: 'round_robin',
      rankingMode: 'points',
      colorMode: 'alternating',
      roundRobinConfig: { cycles: 1 },
    },
  },
  {
    id: 'knockout',
    name: 'Knockout',
    description: 'Single or double elimination bracket with automated progression and grand final reset.',
    isBuiltIn: true,
    tournamentType: 'team',
    format: 'knockout',
    defaults: {
      tournamentType: 'team',
      format: 'knockout',
      rankingMode: 'points',
      colorMode: 'alternating',
      knockoutConfig: {
        doubleElim: false,
        bracketReset: false,
        seeding: 'order',
      },
    },
  },
  {
    id: 'custom',
    name: 'Custom Tournament',
    description: 'Define manual round pairings with full arbiter controls and standings validation.',
    isBuiltIn: true,
    tournamentType: 'team',
    format: 'custom',
    defaults: {
      tournamentType: 'team',
      format: 'custom',
      rankingMode: 'points',
      colorMode: 'alternating',
      customConfig: { roundDefinitions: [] },
    },
  },
]

export function getPresetById(id: string, customTemplates: TournamentPreset[] = []): TournamentPreset | undefined {
  return [...BUILT_IN_PRESETS, ...customTemplates].find((p) => p.id === id)
}

/**
 * Construct a complete TournamentInput starting from a preset and applying optional overrides.
 * Deep-clones nested regulations/swiss objects so presets stay immutable.
 */
export function buildTournamentInputFromPreset(
  preset: TournamentPreset,
  overrides: Partial<TournamentInput> = {}
): TournamentInput {
  const today = new Date().toISOString().split('T')[0]
  const d = preset.defaults

  const base: TournamentInput = {
    name: overrides.name ?? d.name ?? '',
    description: overrides.description ?? d.description ?? '',
    venue: overrides.venue ?? d.venue ?? '',
    arbiter: overrides.arbiter ?? d.arbiter ?? '',
    organization: overrides.organization ?? d.organization ?? '',
    date: overrides.date ?? d.date ?? today,
    tournamentType: overrides.tournamentType ?? d.tournamentType ?? preset.tournamentType,
    brandingTemplate: overrides.brandingTemplate ?? d.brandingTemplate ?? (preset.id === 'presidents_cup_2026' ? 'narxoz' : 'curius'),
    format: overrides.format ?? d.format ?? preset.format,
    rankingMode: overrides.rankingMode ?? d.rankingMode ?? 'points',
    colorMode: overrides.colorMode ?? d.colorMode ?? 'alternating',
    language: overrides.language ?? d.language,
    teamIds: overrides.teamIds ?? (d.teamIds ? [...d.teamIds] : []),
    participantIds: overrides.participantIds ?? (d.participantIds ? [...d.participantIds] : []),
    swiss: overrides.swiss
      ? structuredClone(overrides.swiss)
      : d.swiss
        ? structuredClone(d.swiss)
        : undefined,
    roundRobinConfig: overrides.roundRobinConfig ?? (d.roundRobinConfig ? { ...d.roundRobinConfig } : undefined),
    knockoutConfig: overrides.knockoutConfig ?? (d.knockoutConfig ? { ...d.knockoutConfig } : undefined),
    customConfig: overrides.customConfig ?? (d.customConfig ? structuredClone(d.customConfig) : undefined),
    regulations: overrides.regulations
      ? structuredClone(overrides.regulations)
      : d.regulations
        ? structuredClone(d.regulations)
        : undefined,
    blackHandicapEnabled: overrides.blackHandicapEnabled ?? d.blackHandicapEnabled,
    blackHandicapValue: overrides.blackHandicapValue ?? d.blackHandicapValue,
  }

  return base
}
