import { afterEach, describe, expect, it, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import jsQR from 'jsqr'
import { QRCodeSVG } from 'qrcode.react'
import { PNG } from 'pngjs'
import {
  buildPublicSpectatorRoster,
  buildSpectatorUrl,
  fetchPublicTournamentByCode,
  isLocalhostOrigin,
  parseSpectatorRouteParams,
  publishPublicTournament,
  resolvePublicSpectatorOrigin,
} from '../spectatorDisplay'
import { ensureWorkspacePublicCodes, isValidPublicCode } from '../publicIds'
import {
  buildSupabaseHeaders,
  classifySupabaseKey,
  getDbProviderStatus,
  getPublicTournamentFromDb,
  probePublicDbConnection,
  readPublicTournamentFromDb,
  sanitizePublicTournamentPayload,
  savePublicTournamentToDb,
} from '../../../api/_lib/publicDb'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import type { Participant, Tournament } from '../../types'

/**
 * Parses `qrcode.react` `<QRCodeSVG>` output XML, builds both raw RGBA pixels AND a valid PNG buffer,
 * and decodes the actual rendered pixels through `jsqr` (real camera QR vision decoder).
 */
function decodeQrCodeReactSvgViaPngAndJsQr(url: string, size = 256): { decoded: string | null; pngByteLength: number; moduleCount: number } {
  const markup = renderToStaticMarkup(
    React.createElement(QRCodeSVG, {
      value: url,
      size,
      level: 'M',
      marginSize: 4,
      fgColor: '#0f172a',
      bgColor: '#ffffff',
    })
  )

  const vbMatch = markup.match(/viewBox="0 0 (\d+) (\d+)"/)
  expect(vbMatch).toBeTruthy()
  const modCount = Number(vbMatch![1])
  const paths = [...markup.matchAll(/<path[^>]*fill="#0f172a"[^>]*d="([^"]+)"/g)]
  expect(paths.length).toBeGreaterThan(0)
  const d = paths[0][1]

  const grid: boolean[][] = Array.from({ length: modCount }, () => Array(modCount).fill(false))
  const rectRegex = /M(\d+)[,\s]+(\d+)[,\s]*h(\d+)v(\d+)/g
  let m: RegExpExecArray | null
  while ((m = rectRegex.exec(d)) !== null) {
    const x = Number(m[1])
    const y = Number(m[2])
    const w = Number(m[3])
    const h = Number(m[4])
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (y + dy < modCount && x + dx < modCount) {
          grid[y + dy][x + dx] = true
        }
      }
    }
  }

  const scale = 6
  const imgSize = modCount * scale
  const png = new PNG({ width: imgSize, height: imgSize })
  png.data.fill(255)

  for (let r = 0; r < modCount; r++) {
    for (let c = 0; c < modCount; c++) {
      if (!grid[r][c]) continue
      const y0 = r * scale
      const x0 = c * scale
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const idx = ((y0 + dy) * imgSize + (x0 + dx)) * 4
          png.data[idx] = 15
          png.data[idx + 1] = 23
          png.data[idx + 2] = 42
          png.data[idx + 3] = 255
        }
      }
    }
  }

  const pngBuf = PNG.sync.write(png)
  const parsedPng = PNG.sync.read(pngBuf)
  const scanned = jsQR(new Uint8ClampedArray(parsedPng.data), parsedPng.width, parsedPng.height)
  return { decoded: scanned ? scanned.data : null, pngByteLength: pngBuf.length, moduleCount: modCount }
}

describe('QR Code Production Scannability (Short URLs + Public Codes + Shared DB API)', () => {
  it('encodes ultra-short /s/:code and /s/:code/p/:playerCode URLs (zero hash bloat) and decodes via jsQR', () => {
    const tUrl = buildSpectatorUrl({
      tournamentCode: 'K7M9P2',
      origin: 'https://curius.lol',
    })
    expect(tUrl).toBe('https://curius.lol/s/K7M9P2')
    expect(tUrl).not.toContain('#')
    expect(isLocalhostOrigin(tUrl)).toBe(false)

    const scan1 = decodeQrCodeReactSvgViaPngAndJsQr(tUrl)
    expect(scan1.decoded).toBe(tUrl)
    // Short URL yields compact, ultra-clear Version 2-3 QR matrix (<= 37 modules including 8px quiet zone)
    expect(scan1.moduleCount).toBeLessThanOrEqual(37)

    const pUrl = buildSpectatorUrl({
      tournamentCode: 'K7M9P2',
      playerCode: 'X4R8Q3',
      origin: 'https://curius.lol',
    })
    expect(pUrl).toBe('https://curius.lol/s/K7M9P2/p/X4R8Q3')
    const scan2 = decodeQrCodeReactSvgViaPngAndJsQr(pUrl)
    expect(scan2.decoded).toBe(pUrl)
  })

  it('assigns unique short publicCodes while strictly preserving existing internal UUIDs & relationships', () => {
    const participants: Participant[] = [
      {
        id: 'uuid-participant-1111',
        fullName: 'Malika Tursyn',
        studentId: 'SID-PRIVATE-999',
        email: 'malika@private.edu',
        phone: '+77001234567',
        fideId: '991122',
        gender: 'female',
        university: 'Narxoz',
        faculty: 'DMD',
        academicYear: '2',
        rating: 1850,
        registrationStatus: 'registered',
        eligibilityStatus: 'verified',
        registeredAt: '2026-04-01T00:00:00Z',
        checkedIn: true,
        createdAt: '2026-04-01T00:00:00Z',
        updatedAt: '2026-04-01T00:00:00Z',
      },
      {
        id: 'uuid-participant-2222',
        fullName: 'Adilet Kenzhebay',
        studentId: 'SID-PRIVATE-888',
        gender: 'male',
        university: 'Narxoz',
        faculty: 'IT',
        academicYear: '3',
        rating: 1810,
        registrationStatus: 'registered',
        eligibilityStatus: 'verified',
        registeredAt: '2026-04-01T00:00:00Z',
        checkedIn: true,
        createdAt: '2026-04-01T00:00:00Z',
        updatedAt: '2026-04-01T00:00:00Z',
      },
    ]

    const tournament = {
      id: 'uuid-tournament-aaaa',
      name: 'Short URL Audit Cup',
      date: '2026-04-12',
      venue: 'Hall B',
      tournamentType: 'individual',
      format: 'swiss',
      brandingTemplate: 'narxoz',
      status: 'running',
      desksCount: 1,
      participantIds: ['uuid-participant-1111', 'uuid-participant-2222'],
      teamIds: [],
      rounds: [
        {
          id: 'r-1',
          roundNumber: 1,
          status: 'completed',
          startTime: null,
          isLocked: true,
          matches: [
            {
              id: 'm-1',
              roundId: 'r-1',
              matchType: 'individual',
              boardNumber: 1,
              homeTeamId: 'uuid-participant-1111',
              awayTeamId: 'uuid-participant-2222',
              games: [
                {
                  id: 'g-1',
                  matchId: 'm-1',
                  deskNumber: 1,
                  whitePlayerId: 'uuid-participant-1111',
                  blackPlayerId: 'uuid-participant-2222',
                  result: '1-0',
                },
              ],
            },
          ],
        },
      ],
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-12T00:00:00Z',
    } as unknown as Tournament

    const coded = ensureWorkspacePublicCodes({
      workspaces: [{ tournament, isActive: true }],
      globalParticipants: participants,
      globalPlayers: [],
      globalTeams: [],
    })

    // Internal UUIDs untouched
    expect(coded.workspaces[0].tournament.id).toBe('uuid-tournament-aaaa')
    expect(coded.globalParticipants[0].id).toBe('uuid-participant-1111')
    expect(coded.workspaces[0].tournament.participantIds).toEqual(['uuid-participant-1111', 'uuid-participant-2222'])

    const tCode = coded.workspaces[0].tournament.publicCode!
    const p1Code = coded.globalParticipants[0].publicCode!
    const p2Code = coded.globalParticipants[1].publicCode!
    expect(isValidPublicCode(tCode)).toBe(true)
    expect(isValidPublicCode(p1Code)).toBe(true)
    expect(p1Code).not.toBe(p2Code)

    // Public roster strips BOTH internal UUIDs AND all private student PII
    const roster = buildPublicSpectatorRoster(coded.workspaces[0].tournament, coded.globalParticipants, [], [])
    expect(roster.tournamentCode).toBe(tCode)
    expect(roster.players[0].playerCode).toBe(p1Code)
    expect(roster.players[0].roundsHistory[0].opponentCode).toBe(p2Code)

    const json = JSON.stringify(roster)
    expect(json).not.toContain('uuid-tournament-aaaa')
    expect(json).not.toContain('uuid-participant-1111')
    expect(json).not.toContain('uuid-participant-2222')
    expect(json).not.toContain('SID-PRIVATE')
    expect(json).not.toContain('malika@private.edu')
    expect(json).not.toContain('+77001234567')
    expect(json).not.toContain('991122')
  })

  it('persists sanitized public statistics into the DB adapter & serves read-only lookups cleanly', async () => {
    const sample = {
      tournamentCode: 'TST999',
      brandingTemplate: 'narxoz',
      tournamentName: 'DB Persistence Test',
      venue: 'Main Hall',
      date: '2026-05-01',
      status: 'running',
      isIndividual: true,
      totalRounds: 7,
      completedRounds: 1,
      // Attempt sneaking forbidden keys — sanitizer must strip them cleanly
      tournamentId: 'internal-secret-uuid',
      studentId: 'SID-FORBIDDEN',
      players: [
        {
          playerCode: 'PLY888',
          participantId: 'internal-player-uuid',
          email: 'secret@hidden.com',
          fullName: 'Malika Tursyn',
          points: 1,
        },
      ],
    }

    const sanitized = sanitizePublicTournamentPayload(sample)
    expect(JSON.stringify(sanitized)).not.toContain('internal-secret-uuid')
    expect(JSON.stringify(sanitized)).not.toContain('internal-player-uuid')
    expect(JSON.stringify(sanitized)).not.toContain('SID-FORBIDDEN')
    expect(JSON.stringify(sanitized)).not.toContain('secret@hidden.com')

    const saved = await savePublicTournamentToDb('TST999', sample)
    expect(saved.ok).toBe(true)

    const loaded = await getPublicTournamentFromDb('tst999')
    expect(loaded).not.toBeNull()
    expect(loaded!.tournament.tournamentCode).toBe('TST999')
    expect(loaded!.tournament.tournamentName).toBe('DB Persistence Test')
    expect(JSON.stringify(loaded)).not.toContain('internal-secret-uuid')
  })

  it('parses /s/:code and /s/:code/p/:playerCode routes cleanly plus resolves public origins', () => {
    expect(parseSpectatorRouteParams('/s/ABC123')).toEqual({
      tournamentCode: 'ABC123',
      playerCode: null,
    })
    expect(parseSpectatorRouteParams('/s/abc123/p/xyz789/')).toEqual({
      tournamentCode: 'ABC123',
      playerCode: 'XYZ789',
    })

    const resWithLan = resolvePublicSpectatorOrigin('http://192.168.123.11:5173')
    expect(resWithLan.isLocalhost).toBe(false)
    expect(resWithLan.origin).toBe('http://192.168.123.11:5173')
  })

  describe('Supabase provider priority, sanitization, and safe error handling', () => {
    const ENV_KEYS = [
      'VERCEL',
      'KV_REST_API_URL',
      'KV_REST_API_TOKEN',
      'UPSTASH_REDIS_REST_URL',
      'UPSTASH_REDIS_REST_TOKEN',
      'SUPABASE_URL',
      'SUPABASE_SECRET_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'POSTGRES_URL',
      'DATABASE_URL',
    ] as const
    const originalEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]])) as Record<string, string | undefined>

    const clearDbEnv = () => {
      for (const k of ENV_KEYS) delete process.env[k]
    }

    afterEach(() => {
      for (const k of ENV_KEYS) {
        if (originalEnv[k] === undefined) delete process.env[k]
        else process.env[k] = originalEnv[k]
      }
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    })

    it('prioritizes Supabase over POSTGRES_URL while preserving Upstash and standalone Postgres precedence', () => {
      clearDbEnv()
      process.env.VERCEL = '1'
      expect(getDbProviderStatus()).toEqual({ provider: 'none', databaseConfigured: false })

      process.env.POSTGRES_URL = 'postgresql://user:pass@db.example.com:5432/postgres'
      expect(getDbProviderStatus()).toEqual({ provider: 'postgres', databaseConfigured: true })

      // Vercel Supabase integration often supplies BOTH POSTGRES_URL and SUPABASE_*; Supabase must win
      process.env.SUPABASE_URL = 'https://projref.supabase.co'
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig'
      expect(getDbProviderStatus()).toEqual({ provider: 'supabase', databaseConfigured: true })

      // Upstash Redis remains highest precedence when configured
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis.upstash.io'
      process.env.UPSTASH_REDIS_REST_TOKEN = 'upstash-token-secret'
      expect(getDbProviderStatus()).toEqual({ provider: 'upstash-redis', databaseConfigured: true })
    })

    it('writes to and reads from Supabase REST cleanly while sanitizing reads and redacting errors', async () => {
      clearDbEnv()
      process.env.VERCEL = '1'
      const secretUrl = 'https://myproj.supabase.co'
      const secretKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.supersecretpayload.signaturesig'
      process.env.SUPABASE_URL = secretUrl
      process.env.SUPABASE_SERVICE_ROLE_KEY = secretKey

      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      // 1) Successful upsert
      fetchMock.mockResolvedValueOnce(new Response('', { status: 201 }))
      const saveRes = await savePublicTournamentToDb('SUP777', {
        tournamentCode: 'SUP777',
        tournamentName: 'Supabase Cup',
        tournamentId: 'secret-uuid',
        players: [{ playerCode: 'PLY111', fullName: 'Ali', studentId: 'SID-01', email: 'ali@test.edu', points: 2 }],
      })
      expect(saveRes.ok).toBe(true)
      expect(saveRes.provider).toBe('supabase')
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [postUrl, postInit] = fetchMock.mock.calls[0] as [string, RequestInit]
      expect(postUrl).toBe(`${secretUrl}/rest/v1/curius_public_tournaments?on_conflict=public_code`)
      expect(postInit.method).toBe('POST')
      const postedBody = JSON.parse(String(postInit.body)) as { public_code: string; payload: Record<string, unknown> }
      expect(postedBody.public_code).toBe('SUP777')
      expect(JSON.stringify(postedBody.payload)).not.toContain('secret-uuid')
      expect(JSON.stringify(postedBody.payload)).not.toContain('SID-01')

      // 2) Read re-sanitizes upstream rows defensively (even if legacy/manual DB row kept forbidden keys)
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              updated_at: '2026-11-27T12:00:00Z',
              payload: {
                tournamentCode: 'SUP777',
                tournamentName: 'Supabase Cup',
                id: 'legacy-internal-id',
                players: [{ playerCode: 'PLY111', fullName: 'Ali', participantId: 'legacy-pid', phone: '+77770001122', points: 2 }],
              },
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      const readRes = await readPublicTournamentFromDb('sup777')
      expect(readRes.ok).toBe(true)
      expect(readRes.upstreamError).toBeUndefined()
      expect(readRes.entry).not.toBeNull()
      expect(readRes.entry!.tournament.tournamentCode).toBe('SUP777')
      expect(JSON.stringify(readRes.entry)).not.toContain('legacy-internal-id')
      expect(JSON.stringify(readRes.entry)).not.toContain('legacy-pid')
      expect(JSON.stringify(readRes.entry)).not.toContain('+77770001122')

      // 3) Missing-table error returns helpful schema message with zero secrets
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.curius_public_tournaments' in the schema cache" }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        )
      )
      const missingTbl = await readPublicTournamentFromDb('SUP777')
      expect(missingTbl.ok).toBe(false)
      expect(missingTbl.upstreamError).toBe(true)
      expect(missingTbl.error).toContain('curius_public_tournaments')
      expect(missingTbl.error).not.toContain(secretKey)
      expect(missingTbl.error).not.toContain('myproj.supabase.co')

      // 4) Network throw containing raw URL/token never leaks credentials
      fetchMock.mockRejectedValueOnce(new Error(`fetch failed at ${secretUrl}/rest/v1 with Bearer ${secretKey}`))
      const netErr = await savePublicTournamentToDb('SUP777', { tournamentCode: 'SUP777', tournamentName: 'X', players: [] })
      expect(netErr.ok).toBe(false)
      expect(netErr.upstreamError).toBe(true)
      expect(netErr.error).not.toContain(secretKey)
      expect(netErr.error).not.toContain('myproj.supabase.co')
      expect(netErr.error).not.toContain('supersecretpayload')
    })

    it('supports modern sb_secret_ keys without Authorization Bearer header and probes table readiness', async () => {
      clearDbEnv()
      process.env.VERCEL = '1'
      const opaqueKey = 'sb_secret_TestOpaqueKey1234567890'
      // Even if user pasted /rest/v1 suffix, normalize cleanly
      process.env.SUPABASE_URL = 'https://newproj.supabase.co/rest/v1/'
      process.env.SUPABASE_SERVICE_ROLE_KEY = opaqueKey

      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      fetchMock.mockResolvedValueOnce(new Response('', { status: 201 }))
      const writeRes = await savePublicTournamentToDb('MOD123', {
        tournamentCode: 'MOD123',
        tournamentName: 'Modern Key Open',
        players: [],
      })
      expect(writeRes.ok).toBe(true)
      const [postUrl, postInit] = fetchMock.mock.calls[0] as [string, RequestInit]
      expect(postUrl).toBe('https://newproj.supabase.co/rest/v1/curius_public_tournaments?on_conflict=public_code')
      const reqHeaders = postInit.headers as Record<string, string>
      expect(reqHeaders.apikey).toBe(opaqueKey)
      expect(reqHeaders.Authorization).toBeUndefined()

      // Health probe check verifies read access and redacts opaque key on error
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      const probeOk = await probePublicDbConnection()
      expect(probeOk.reachable).toBe(true)
      expect(probeOk.provider).toBe('supabase')

      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ message: `bad key ${opaqueKey}` }), { status: 401 }))
      const probeErr = await probePublicDbConnection()
      expect(probeErr.reachable).toBe(false)
      expect(probeErr.error).not.toContain(opaqueKey)
      expect(probeErr.error).toContain('401')
    })

    it('synchronizes client rosters via /api/public/sync, preserves existing workspace data, and surfaces HTTP/network errors', async () => {
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      const sampleRoster = buildPublicSpectatorRoster(
        {
          id: 'tid-sync-1',
          publicCode: 'SYN999',
          name: 'Sync Check Cup',
          date: '2026-06-01',
          tournamentType: 'individual',
          format: 'swiss',
          status: 'running',
          participantIds: [],
          teamIds: [],
          rounds: [],
          createdAt: '2026-06-01T00:00:00Z',
          updatedAt: '2026-06-01T00:00:00Z',
        } as unknown as Tournament,
        [],
        [],
        []
      )

      // 1) Successful /api/public/sync response
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, provider: 'supabase', updatedAt: '2026-06-01T12:00:00Z' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      const okSync = await publishPublicTournament(sampleRoster)
      expect(okSync.ok).toBe(true)
      expect(okSync.provider).toBe('supabase')

      // 2) Upstream failure preserves error & upstreamError flag
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, provider: 'supabase', error: 'Supabase error HTTP 502' }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      const errSync = await publishPublicTournament(sampleRoster)
      expect(errSync.ok).toBe(false)
      expect(errSync.upstreamError).toBe(true)
      expect(errSync.error).toContain('502')

      // 3) Spectator fetch distinguishes backend 502 vs genuine 404
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, error: 'Database lookup failed' }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      const specErr = await fetchPublicTournamentByCode('SYN999')
      expect(specErr.found).toBe(false)
      expect(specErr.upstreamError).toBe(true)

      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, error: 'Tournament not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      const specMissing = await fetchPublicTournamentByCode('SYN999')
      expect(specMissing.found).toBe(false)
      expect(specMissing.upstreamError).toBeUndefined()

      // 4) Store syncAllPublicTournaments syncs existing inactive+active workspaces non-destructively
      const prevWorkspaces = useWorkspaceStore.getState().workspaces
      useWorkspaceStore.setState({
        workspaces: [
          {
            isActive: false,
            tournament: {
              id: 'existing-uuid-preserve',
              publicCode: 'EXS456',
              name: 'Pre-Existing Inactive Cup',
              date: '2026-01-15',
              tournamentType: 'individual',
              format: 'swiss',
              status: 'running',
              participantIds: [],
              teamIds: [],
              rounds: [],
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-15T00:00:00Z',
            } as unknown as Tournament,
          },
        ],
      })
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, provider: 'supabase', updatedAt: '2026-06-01T12:05:00Z' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      const bulkRes = await useWorkspaceStore.getState().syncAllPublicTournaments({ force: true })
      expect(bulkRes.synced).toBe(1)
      expect(bulkRes.failed).toBe(0)
      expect(useWorkspaceStore.getState().workspaces[0].tournament.id).toBe('existing-uuid-preserve')
      useWorkspaceStore.setState({ workspaces: prevWorkspaces })
    })

    it('unwraps Node fetch error.cause and diagnoses misconfigured SUPABASE_URL formats safely', async () => {
      clearDbEnv()
      process.env.VERCEL = '1'
      process.env.SUPABASE_SERVICE_ROLE_KEY = '"sb_secret_QuotedTestKey999"'

      // 1) Quoted valid URL strips quotes cleanly and reaches fetch
      process.env.SUPABASE_URL = ' "https://quotedproj.supabase.co" '
      const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      vi.stubGlobal('fetch', fetchMock)
      const quotedOk = await probePublicDbConnection()
      expect(quotedOk.reachable).toBe(true)
      expect(quotedOk.diagnostics?.urlValid).toBe(true)
      expect(quotedOk.diagnostics?.hostShape).toBe('<ref>.supabase.co')
      expect(fetchMock.mock.calls[0][0]).toBe('https://quotedproj.supabase.co/rest/v1/curius_public_tournaments?select=public_code&limit=1')

      // 2) Direct DB host (db.*.supabase.co) fails fast with clear actionable guidance
      process.env.SUPABASE_URL = 'https://db.myproj.supabase.co'
      const dbHostProbe = await probePublicDbConnection()
      expect(dbHostProbe.reachable).toBe(false)
      expect(dbHostProbe.error).toContain('db.*.supabase.co')
      expect(dbHostProbe.diagnostics?.urlValid).toBe(false)
      expect(dbHostProbe.diagnostics?.hostShape).toBe('db.<ref>.supabase.co')

      // 3) PostgreSQL DSN pasted into SUPABASE_URL fails safely without exposing password
      process.env.SUPABASE_URL = 'postgresql://postgres:TopSecretPw123@db.myproj.supabase.co:5432/postgres'
      const dsnProbe = await probePublicDbConnection()
      expect(dsnProbe.reachable).toBe(false)
      expect(dsnProbe.error).toContain('PostgreSQL connection string')
      expect(dsnProbe.error).not.toContain('TopSecretPw123')

      // 4) Dashboard URL pasted into SUPABASE_URL fails cleanly
      process.env.SUPABASE_URL = 'https://supabase.com/dashboard/project/myproj'
      const dashProbe = await probePublicDbConnection()
      expect(dashProbe.reachable).toBe(false)
      expect(dashProbe.error).toContain('supabase.com')
      expect(dashProbe.diagnostics?.hostShape).toBe('supabase.com')

      // 5) Undici TypeError("fetch failed", { cause }) unwraps ENOTFOUND / TLS code & redacts host/key
      process.env.SUPABASE_URL = 'https://myproj.supabase.co'
      const dnsCause = Object.assign(new Error('getaddrinfo ENOTFOUND myproj.supabase.co'), {
        code: 'ENOTFOUND',
        syscall: 'getaddrinfo',
      })
      const undiciErr = Object.assign(new TypeError('fetch failed'), { cause: dnsCause })
      fetchMock.mockRejectedValueOnce(undiciErr)
      const probeFail = await probePublicDbConnection()
      expect(probeFail.reachable).toBe(false)
      expect(probeFail.error).toContain('ENOTFOUND')
      expect(probeFail.error).not.toContain('myproj.supabase.co')
      expect(probeFail.diagnostics?.fetchErrorCode).toBe('ENOTFOUND')
      expect(probeFail.diagnostics?.fetchCause).toContain('ENOTFOUND')
      expect(probeFail.diagnostics?.fetchCause).not.toContain('myproj.supabase.co')

      fetchMock.mockRejectedValueOnce(undiciErr)
      const saveFail = await savePublicTournamentToDb('NET123', {
        tournamentCode: 'NET123',
        tournamentName: 'Cause Test',
        players: [],
      })
      expect(saveFail.ok).toBe(false)
      expect(saveFail.error).toContain('ENOTFOUND')
      expect(saveFail.error).not.toContain('sb_secret_QuotedTestKey999')
    })

    it('authenticates sb_secret_ keys strictly via apikey (never as JWT), supports SUPABASE_SECRET_KEY, and identifies gateway vs PostgREST 401 sources cleanly', async () => {
      // 1) Direct header formatting check for new sb_secret_ vs legacy JWT keys
      expect(classifySupabaseKey('sb_secret_AbCdEf123456')).toBe('sb_secret')
      expect(classifySupabaseKey('sb_publishable_Public123')).toBe('sb_publishable')
      expect(classifySupabaseKey('eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig123')).toBe('jwt')

      const secretHeaders = buildSupabaseHeaders('sb_secret_AbCdEf123456', { Accept: 'application/json' })
      expect(secretHeaders.apikey).toBe('sb_secret_AbCdEf123456')
      expect(secretHeaders['User-Agent']).toBe('curius-server/3.0')
      expect(secretHeaders.Authorization).toBeUndefined()

      const jwtKey = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig123'
      const jwtHeaders = buildSupabaseHeaders(jwtKey, { Accept: 'application/json' })
      expect(jwtHeaders.apikey).toBe(jwtKey)
      expect(jwtHeaders.Authorization).toBe(`Bearer ${jwtKey}`)
      expect(jwtHeaders['User-Agent']).toBe('curius-server/3.0')

      // 2) SUPABASE_SECRET_KEY normalization strips accidental Bearer prefix, quotes & newlines
      clearDbEnv()
      process.env.VERCEL = '1'
      process.env.SUPABASE_URL = 'https://authproj.supabase.co'
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'stale-legacy-value'
      process.env.SUPABASE_SECRET_KEY = ' "Bearer sb_secret_CleanSecretKey789\n" '

      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      // Gateway 401 JSON ("Invalid API key")
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Invalid API key sb_secret_CleanSecretKey789' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json', 'x-sb-error-code': 'invalid_api_key' },
        })
      )
      const gw401 = await probePublicDbConnection()
      expect(gw401.reachable).toBe(false)
      expect(gw401.diagnostics?.keyEnvSource).toBe('SUPABASE_SECRET_KEY')
      expect(gw401.diagnostics?.keyFormat).toBe('sb_secret')
      expect(gw401.diagnostics?.hadBearerPrefix).toBe(true)
      expect(gw401.diagnostics?.hadWhitespaceOrQuotes).toBe(true)
      expect(gw401.diagnostics?.authHeadersSent).toEqual(['apikey'])
      expect(gw401.diagnostics?.authSource).toBe('supabase-gateway')
      expect(gw401.diagnostics?.upstreamCode).toBe('invalid_api_key')
      expect(gw401.error).toContain('supabase-gateway')
      expect(gw401.error).not.toContain('sb_secret_CleanSecretKey789')
      expect(gw401.diagnostics?.upstreamMessage).not.toContain('sb_secret_CleanSecretKey789')

      const sentReqHeaders = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>
      expect(sentReqHeaders.apikey).toBe('sb_secret_CleanSecretKey789')
      expect(sentReqHeaders.Authorization).toBeUndefined()

      // Gateway empty-body 401 (browser User-Agent block signature)
      fetchMock.mockResolvedValueOnce(new Response('', { status: 401 }))
      const empty401 = await probePublicDbConnection()
      expect(empty401.diagnostics?.authSource).toBe('supabase-gateway')
      expect(empty401.diagnostics?.bodyLength).toBe(0)
      expect(empty401.error).toContain('empty response body')

      // PostgREST 401 with PGRST301 + WWW-Authenticate
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 'PGRST301', message: 'JWSError (Invalid number of parts: Expected 3 parts; got 1)' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json', 'WWW-Authenticate': 'Bearer error="invalid_token"' },
        })
      )
      const pg401 = await probePublicDbConnection()
      expect(pg401.diagnostics?.authSource).toBe('postgrest')
      expect(pg401.diagnostics?.upstreamCode).toBe('PGRST301')
      expect(pg401.diagnostics?.wwwAuthenticate).toContain('invalid_token')
      expect(pg401.error).toContain('postgrest')
      expect(pg401.error).toContain('PGRST301')

      // 3) Accidental sb_publishable_ key fails cleanly before hitting Supabase
      process.env.SUPABASE_SECRET_KEY = 'sb_publishable_NotASecretKey'
      const pubErr = await probePublicDbConnection()
      expect(pubErr.reachable).toBe(false)
      expect(pubErr.diagnostics?.keyFormat).toBe('sb_publishable')
      expect(pubErr.error).toContain('publishable key')
      expect(pubErr.error).not.toContain('NotASecretKey')
    })
  })
})
