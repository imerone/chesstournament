import { describe, expect, it } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import jsQR from 'jsqr'
import { QRCodeSVG } from 'qrcode.react'
import { PNG } from 'pngjs'
import {
  buildPublicSpectatorRoster,
  buildSpectatorUrl,
  decodePortableRosterPayload,
  encodePortableRosterPayload,
  isLocalhostOrigin,
  parseSpectatorRouteParams,
  resolvePublicSpectatorOrigin,
} from '../spectatorDisplay'
import type { Participant, Tournament } from '../../types'

/**
 * Parses `qrcode.react` `<QRCodeSVG>` output XML, builds both raw RGBA pixels AND a valid PNG buffer,
 * and decodes the actual rendered pixels through `jsqr` (real camera QR vision decoder).
 */
function decodeQrCodeReactSvgViaPngAndJsQr(url: string, size = 256): { decoded: string | null; pngByteLength: number } {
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
  // Matches `M4 4h7v1H4z` as well as `M34,4 h7v1H34z`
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
  return { decoded: scanned ? scanned.data : null, pngByteLength: pngBuf.length }
}

describe('QR Code Production Scannability (qrcode.react + jsQR Decoder) & Spectator Routing', () => {
  it('renders qrcode.react SVG cleanly and decodes PNG pixels with jsQR to exact LAN/Public URLs', () => {
    const lanUrl = buildSpectatorUrl({
      tournamentId: 't-narxoz-2026',
      origin: 'http://192.168.123.11:5173',
    })
    expect(lanUrl).toBe('http://192.168.123.11:5173/spectator?tournamentId=t-narxoz-2026')
    expect(isLocalhostOrigin(lanUrl)).toBe(false)

    const scan1 = decodeQrCodeReactSvgViaPngAndJsQr(lanUrl)
    expect(scan1.pngByteLength).toBeGreaterThan(300)
    expect(scan1.decoded).toBe(lanUrl)

    const playerDirectUrl = buildSpectatorUrl({
      tournamentId: 't-narxoz-2026',
      playerId: 'p-42',
      origin: 'https://chess.narxoz.kz',
    })
    const scan2 = decodeQrCodeReactSvgViaPngAndJsQr(playerDirectUrl)
    expect(scan2.decoded).toBe(playerDirectUrl)
  })

  it('resolves non-localhost LAN or deployed public origin cleanly and flags localhost safely', () => {
    expect(isLocalhostOrigin('http://localhost:5173')).toBe(true)
    expect(isLocalhostOrigin('http://127.0.0.1:4173')).toBe(true)
    expect(isLocalhostOrigin('http://192.168.123.11:5173')).toBe(false)
    expect(isLocalhostOrigin('https://curius-chess.vercel.app')).toBe(false)

    const resWithLan = resolvePublicSpectatorOrigin('http://192.168.123.11:5173')
    expect(resWithLan.isLocalhost).toBe(false)
    expect(resWithLan.origin).toBe('http://192.168.123.11:5173')
  })

  it('round-trips compressed portable roster payload without exposing PII and decodes via jsQR in full QR URL', () => {
    const participants: Participant[] = [
      {
        id: 'p-1',
        fullName: 'Malika Tursyn',
        studentId: 'SID-PRIVATE-999',
        email: 'malika@private.edu',
        phone: '+77001234567',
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
        id: 'p-2',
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
      id: 't-qr-1',
      name: 'Portable Offline QR Cup',
      date: '2026-04-12',
      venue: 'Hall B',
      tournamentType: 'individual',
      format: 'swiss',
      brandingTemplate: 'narxoz',
      status: 'running',
      desksCount: 1,
      participantIds: ['p-1', 'p-2'],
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
              homeTeamId: 'p-1',
              awayTeamId: 'p-2',
              games: [
                {
                  id: 'g-1',
                  matchId: 'm-1',
                  deskNumber: 1,
                  whitePlayerId: 'p-1',
                  blackPlayerId: 'p-2',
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

    const roster = buildPublicSpectatorRoster(tournament, participants, [], [])
    expect(JSON.stringify(roster)).not.toContain('SID-PRIVATE')
    expect(JSON.stringify(roster)).not.toContain('malika@private.edu')
    expect(JSON.stringify(roster)).not.toContain('+77001234567')

    const token = encodePortableRosterPayload(roster)
    const portableUrl = buildSpectatorUrl({
      tournamentId: tournament.id,
      origin: 'https://curius-app.vercel.app',
      portableRoster: roster,
      includePortableFallback: true,
    })

    const { decoded: scannedUrl } = decodeQrCodeReactSvgViaPngAndJsQr(portableUrl)
    expect(scannedUrl).toBe(portableUrl)

    const parsedUrl = new URL(scannedUrl!)
    const route = parseSpectatorRouteParams(parsedUrl.pathname, parsedUrl.search, parsedUrl.hash)
    expect(route.tournamentId).toBe('t-qr-1')
    expect(route.portableData).toBe(token)

    const restored = decodePortableRosterPayload(route.portableData!)
    expect(restored).not.toBeNull()
    expect(restored!.tournamentName).toBe('Portable Offline QR Cup')
    expect(restored!.brandingTemplate).toBe('narxoz')
    expect(restored!.players).toHaveLength(2)
    expect(restored!.players[0].fullName).toBe('Malika Tursyn')
    expect(restored!.players[0].points).toBe(1)
    expect(restored!.players[0].roundsHistory[0].opponentName).toBe('Adilet Kenzhebay')
    expect(JSON.stringify(restored)).not.toContain('SID-PRIVATE')
  })

  it('parses query params, short params, path params, trailing slashes, and fragment tokens consistently', () => {
    expect(parseSpectatorRouteParams('/spectator/', '?tournamentId=t1&playerId=p2', '')).toEqual({
      tournamentId: 't1',
      playerId: 'p2',
      portableData: null,
    })
    expect(parseSpectatorRouteParams('/spectator', '?t=t9&p=p8', '#d=abc123')).toEqual({
      tournamentId: 't9',
      playerId: 'p8',
      portableData: 'abc123',
    })
    expect(parseSpectatorRouteParams('/spectator/t-path/p-path', '', '')).toEqual({
      tournamentId: 't-path',
      playerId: 'p-path',
      portableData: null,
    })
  })
})
