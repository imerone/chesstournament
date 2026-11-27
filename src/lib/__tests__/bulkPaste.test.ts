import { beforeEach, describe, expect, it } from 'vitest'
import {
  bulkDraftToParticipantInput,
  parseBulkPlayersText,
  parseBulkTeamsText,
  validateBulkPlayerRows,
  validateBulkTeamRows,
} from '../bulkPaste'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import type { Participant, Player, Team } from '../../types'

describe('Bulk Paste Players & Teams Parsers & Validators', () => {
  it('parses Method A (simple one-name-per-line paste) with optional defaults', () => {
    const raw = `Aigerim Nurlanova\nBekzat Tolegen\n\nSanzhar Alimov`
    const drafts = parseBulkPlayersText(raw)
    expect(drafts).toHaveLength(3)
    expect(drafts[0].fullName).toBe('Aigerim Nurlanova')
    expect(drafts[0].gender).toBe('unspecified')
    expect(drafts[0].eligibilityStatus).toBe('pending')

    const res = validateBulkPlayerRows(drafts, [])
    expect(res.validCount).toBe(3)
    expect(res.invalidCount).toBe(0)
  })

  it('parses Method B (structured tab/multi-space/CSV paste) including exact user example', () => {
    const raw = [
      'Full Legal Name\tStudent ID\tGender\tUniversity\tFaculty\tYear\tRating\tEligibility',
      'Kanat Kenisov    12345    Men    Narxoz    DMD    4    1500    Verified',
      'Daniyar Smagulov 12346    Men    Narxoz    IT     1    1200    Pending',
      'Madina Serikova,12347,Women,Narxoz,Business,2,1650,Verified',
    ].join('\n')

    const drafts = parseBulkPlayersText(raw)
    expect(drafts).toHaveLength(3)

    expect(drafts[0]).toMatchObject({
      fullName: 'Kanat Kenisov',
      studentId: '12345',
      gender: 'male',
      university: 'Narxoz',
      faculty: 'DMD',
      academicYear: '4',
      rating: '1500',
      eligibilityStatus: 'verified',
    })

    expect(drafts[1]).toMatchObject({
      fullName: 'Daniyar Smagulov',
      studentId: '12346',
      gender: 'male',
      university: 'Narxoz',
      faculty: 'IT',
      academicYear: '1',
      rating: '1200',
      eligibilityStatus: 'pending',
    })

    expect(drafts[2]).toMatchObject({
      fullName: 'Madina Serikova',
      studentId: '12347',
      gender: 'female',
      faculty: 'Business',
      academicYear: '2',
      rating: '1650',
      eligibilityStatus: 'verified',
    })

    const pInput = bulkDraftToParticipantInput(drafts[0])
    expect(pInput.academicYear).toBe(4)
    expect(pInput.rating).toBe(1500)
    expect(pInput.eligibilityStatus).toBe('verified')
  })

  it('detects duplicate players against existing records and within pasted batch, plus invalid rows', () => {
    const existing: Participant[] = [
      {
        id: 'p-1',
        fullName: 'Kanat Kenisov',
        studentId: '12345',
        gender: 'male',
        registeredAt: '2026-01-01T00:00:00Z',
        registrationStatus: 'registered',
        eligibilityStatus: 'verified',
        checkedIn: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ]

    const drafts = parseBulkPlayersText(
      [
        'Kanat Kenisov\t99999\tMen\tNarxoz\tDMD\t4\t1500\tVerified', // dup name
        'New Player\t12345\tWomen\tNarxoz\tLaw\t1\t1300\tPending', // dup studentId
        'Valid Player\t77777\tWomen\tNarxoz\tIT\t2\t1400\tVerified', // valid
        'Valid Player\t88888\tWomen\tNarxoz\tIT\t2\t1400\tVerified', // dup inside batch
      ].join('\n')
    )

    const { validated, validCount, invalidCount, duplicateCount } = validateBulkPlayerRows(drafts, existing)
    expect(validCount).toBe(1)
    expect(invalidCount).toBe(3)
    expect(duplicateCount).toBe(3)
    expect(validated[0].isDuplicate).toBe(true)
    expect(validated[1].isDuplicate).toBe(true)
    expect(validated[2].valid).toBe(true)
    expect(validated[3].isDuplicate).toBe(true)
  })

  it('parses and validates bulk teams with members, codes, existing player assignment, and duplicates', () => {
    const existingTeams: Team[] = [
      { id: 't-1', name: 'Existing Team', code: 'EXT', createdAt: '2026-01-01T00:00:00Z' },
    ]
    const existingPlayers: Player[] = [
      { id: 'pl-1', teamId: 't-1', name: 'Timur K', deskNumber: 1, createdAt: '2026-01-01T00:00:00Z' },
    ]

    const drafts = parseBulkTeamsText(
      [
        'Narxoz Knights | NK | Timur K, Arman B, Dias M',
        'Almaty Rooks: Aibek T, Nurlan S',
        'Existing Team | EXT',
      ].join('\n'),
      existingTeams,
      existingPlayers
    )

    expect(drafts).toHaveLength(3)
    expect(drafts[0].name).toBe('Narxoz Knights')
    expect(drafts[0].code).toBe('NK')
    expect(drafts[0].assignedPlayerIds).toEqual(['pl-1'])
    expect(drafts[0].membersText).toBe('Arman B, Dias M')

    expect(drafts[1].name).toBe('Almaty Rooks')
    expect(drafts[1].code).toBe('AR')
    expect(drafts[1].membersText).toBe('Aibek T, Nurlan S')

    const validation = validateBulkTeamRows(drafts, existingTeams)
    expect(validation.validCount).toBe(2)
    expect(validation.invalidCount).toBe(1)
    expect(validation.duplicateCount).toBe(1)
    expect(validation.validated[2].isDuplicate).toBe(true)
  })

  it('matches global participants during bulk team parsing without recreating them', () => {
    const existingParticipants: Participant[] = [
      {
        id: 'gp-101',
        fullName: 'Kanat Kenisov',
        gender: 'male',
        rating: 1500,
        registeredAt: '2026-01-01T00:00:00Z',
        registrationStatus: 'registered',
        eligibilityStatus: 'verified',
        checkedIn: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ]

    const drafts = parseBulkTeamsText(
      'Narxoz Eagles | NE | Kanat Kenisov, New Member',
      [],
      [],
      existingParticipants
    )
    expect(drafts[0].assignedPlayerIds).toEqual(['gp-101'])
    expect(drafts[0].membersText).toBe('New Member')
  })
})

describe('WorkspaceStore Global-Tournament Participant & Team Connections', () => {
  beforeEach(() => {
    useWorkspaceStore.setState({
      globalTeams: [],
      globalPlayers: [],
      globalParticipants: [],
      workspaces: [],
      activeWorkspaceId: null,
      auditLog: [],
    })
  })

  it('links, removes without deleting global records, and assigns global participants to teams preserving IDs', () => {
    const store = useWorkspaceStore.getState()
    const p1 = store.addParticipant({
      fullName: 'Alina Kim',
      gender: 'female',
      rating: 1650,
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      checkedIn: true,
    })
    const p2 = store.addParticipant({
      fullName: 'Timur Serik',
      gender: 'male',
      rating: 1720,
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      checkedIn: true,
    })

    const tId = store.createWorkspace({
      name: 'University Cup',
      venue: 'Almaty',
      arbiter: 'IA',
      organization: 'Narxoz',
      date: '2026-11-28',
      tournamentType: 'individual',
      format: 'swiss',
      rankingMode: 'points',
      colorMode: 'alternating',
      teamIds: [],
      participantIds: [p1],
    })

    store.addParticipantsToTournament(tId, [p1, p2])
    expect(useWorkspaceStore.getState().getWorkspaceParticipants(tId).map((p) => p.id)).toEqual([p1, p2])

    // Removing from tournament keeps global record intact
    store.removeParticipantFromTournament(tId, p1)
    expect(useWorkspaceStore.getState().getWorkspaceParticipants(tId).map((p) => p.id)).toEqual([p2])
    expect(useWorkspaceStore.getState().globalParticipants.some((p) => p.id === p1)).toBe(true)

    // Assigning global participant to team promotes into globalPlayers with the exact same ID
    const tmId = store.addTeam({ name: 'Narxoz Knights', code: 'NK' })
    store.assignParticipantToTeam(p1, tmId, 1)

    const updatedGlobalPt = useWorkspaceStore.getState().globalParticipants.find((p) => p.id === p1)
    const linkedTeamPl = useWorkspaceStore.getState().globalPlayers.find((p) => p.id === p1)
    expect(updatedGlobalPt?.teamId).toBe(tmId)
    expect(linkedTeamPl?.id).toBe(p1)
    expect(linkedTeamPl?.deskNumber).toBe(1)

    // Assigning & removing team from team tournament preserves global team
    const tmTourId = store.createWorkspace({
      name: 'Team League',
      venue: 'Almaty',
      arbiter: 'IA',
      organization: 'Narxoz',
      date: '2026-11-28',
      tournamentType: 'team',
      format: 'round_robin',
      rankingMode: 'points',
      colorMode: 'alternating',
      teamIds: [tmId],
    })
    store.removeTeamFromTournament(tmTourId, tmId)
    expect(useWorkspaceStore.getState().getWorkspaceTeams(tmTourId)).toHaveLength(0)
    expect(useWorkspaceStore.getState().globalTeams).toHaveLength(1)
    store.addTeamsToTournament(tmTourId, [tmId])
    expect(useWorkspaceStore.getState().getWorkspaceTeams(tmTourId)).toHaveLength(1)
  })
})
