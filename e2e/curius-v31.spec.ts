import { test, expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'

function parseRgb(str: string): [number, number, number] {
  const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i)
  if (!m) return [0, 0, 0]
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const srgb = [r, g, b].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2]
}

function contrastRatio(rgb1: [number, number, number], rgb2: [number, number, number]): number {
  const l1 = relativeLuminance(rgb1)
  const l2 = relativeLuminance(rgb2)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

async function loginAsAdmin(page: Page) {
  await page.goto('/login')
  await page.fill('#login-email', 'admin@curius.lol')
  await page.fill('#login-password', 'curius2024')
  await page.click('.auth-submit-btn')
  await expect(page).not.toHaveURL(/\/login$/)
}

async function readDownloadedPdfHeader(downloadPath: string): Promise<string> {
  const buf = fs.readFileSync(downloadPath)
  expect(buf.byteLength).toBeGreaterThan(1500)
  return buf.subarray(0, 5).toString('utf8')
}

test.describe('Curius v3.1 End-to-End Acceptance Suite', () => {
  test('1. Login themes (Light & Dark), contrast, persistence, zero-reload i18n, and registration/login', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))

    await page.goto('/login')
    await expect(page.locator('#login-email')).toBeVisible()
    await expect(page.locator('#login-password')).toBeVisible()

    // Inject navigation marker to ensure switching theme or language never performs a hard reload
    await page.evaluate(() => {
      ;(window as any).__stayAlive = 'yes'
    })

    // Switch to Light mode before auth
    const themeToggle = page.getByTestId('auth-theme-toggle')
    const currentTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
    if (currentTheme !== 'light') {
      await themeToggle.click()
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

    // Wait for input color/bg CSS to settle cleanly and verify WCAG AA contrast
    await page.waitForTimeout(50)
    const lightContrast = await page.evaluate(() => {
      const card = document.querySelector('.auth-card') as HTMLElement
      const title = document.querySelector('.auth-title') as HTMLElement
      const input = document.querySelector('#login-email') as HTMLElement
      const label = document.querySelector('label[for="login-email"]') as HTMLElement
      return {
        cardBg: getComputedStyle(card).backgroundColor,
        titleColor: getComputedStyle(title).color,
        labelColor: getComputedStyle(label).color,
        inputBg: getComputedStyle(input).backgroundColor,
        inputColor: getComputedStyle(input).color,
      }
    })
    expect(contrastRatio(parseRgb(lightContrast.cardBg), parseRgb(lightContrast.titleColor))).toBeGreaterThan(4.5)
    expect(contrastRatio(parseRgb(lightContrast.cardBg), parseRgb(lightContrast.labelColor))).toBeGreaterThan(4.5)
    expect(contrastRatio(parseRgb(lightContrast.inputBg), parseRgb(lightContrast.inputColor))).toBeGreaterThan(4.5)

    // Theme persists across full page refresh before login
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

    // Switch back to Dark mode and verify persistence
    await themeToggle.click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

    // Language switching pre-login without page reload
    await page.evaluate(() => {
      ;(window as any).__langMarker = 'alive'
    })
    await page.getByTestId('lang-ru').click()
    await expect(page.locator('.auth-title')).toContainText('Вход')
    await page.getByTestId('lang-kz').click()
    await expect(page.locator('.auth-title')).toContainText(/кіру/i)
    await page.getByTestId('lang-en').click()
    expect(await page.evaluate(() => (window as any).__langMarker)).toBe('alive')

    // Register a new user account cleanly then log back in as admin
    await page.goto('/register')
    await page.fill('#reg-name', 'Arbiter Tester')
    await page.fill('#reg-email', 'arbiter.e2e@curius.lol')
    await page.locator('input[type="password"]').first().fill('ChessTest2026!')
    await page.locator('input[type="password"]').nth(1).fill('ChessTest2026!')
    await page.click('.auth-submit-btn')
    await expect(page).not.toHaveURL(/\/register$/)

    // Logout via sidebar button & sign in with seeded Admin account
    await page.locator('aside button:has(svg.lucide-log-out)').click()
    await expect(page).toHaveURL(/\/login$/)
    await loginAsAdmin(page)
    await expect(page.locator('aside')).toBeVisible()
    expect(errors).toEqual([])
  })

  test('2. Full workflow: 20-player Individual Swiss (Narxoz/Curius), no Registration, PDFs, Live Windows, Team Round Robin & responsiveness', async ({ page, context }, testInfo) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))

    await loginAsAdmin(page)

    // Verify simplified Global Navigation (Home, Tournaments, Teams, Players, Administration)
    const asideText = await page.locator('aside').innerText()
    expect(asideText).toContain('Home')
    expect(asideText).toContain('Tournaments')
    expect(asideText).toContain('Teams')
    expect(asideText).toContain('Players')
    expect(asideText).toContain('Administration')

    // Step 1: Create two Teams & Players first so Team workflow works end-to-end too
    await page.goto('/teams')
    for (const [name, code] of [['Narxoz Knights', 'NK'], ['Almaty Rooks', 'AR']]) {
      await page.locator('main button.btn-primary').first().click()
      await page.locator('.modal input[type="text"]').nth(0).fill(name)
      await page.locator('.modal input[type="text"]').nth(1).fill(code)
      await page.locator('.modal button[type="submit"]').click()
    }
    await expect(page.locator('body')).toContainText('Narxoz Knights')
    await expect(page.locator('body')).toContainText('Almaty Rooks')

    await page.goto('/players')
    await page.getByTestId('tab-team-players').click()
    for (const [teamName, pName] of [['Narxoz Knights', 'Timur Desk1'], ['Almaty Rooks', 'Arman Desk1']]) {
      await page.locator('main button.btn-primary').first().click()
      await page.locator('.modal').getByText(teamName).first().click()
      await page.locator('.modal input[type="text"]').first().fill(pName)
      await page.locator('.modal button[type="submit"]').click()
    }

    // Step 2: Create 20-player Individual Swiss tournament with Narxoz Template
    await page.goto('/tournaments')
    await page.getByTestId('create-tournament-btn').click()
    await expect(page.getByTestId('tournament-wizard-modal')).toBeVisible()
    // Assert only 2 templates exist
    await expect(page.locator('[data-testid^="wizard-template-"]')).toHaveCount(2)
    await page.getByTestId('wizard-template-narxoz').click()
    await page.fill('#wizard-name', 'Narxoz Open E2E 2026')
    await page.getByTestId('wizard-type-select').selectOption('individual')
    await page.getByTestId('wizard-format-select').selectOption('swiss')
    await page.getByTestId('wizard-submit-btn').click()

    // Should enter tournament workspace immediately
    await expect(page).toHaveURL(/\/tournament\/dashboard/)
    await expect(page.locator('aside nav')).toContainText('Overview')
    const tId = await page.evaluate(() => localStorage.getItem('curius-active-workspace'))
    expect(tId).toBeTruthy()

    // Assert Simplified Tournament Navigation (NO Registration, NO Arbiter tab, ONLY 2 Live Windows)
    const tNavText = await page.locator('aside nav').innerText()
    expect(tNavText).toContain('Overview')
    expect(tNavText).toContain('Rules')
    expect(tNavText).toContain('Participants')
    expect(tNavText).toContain('Rounds')
    expect(tNavText).toContain('Standings')
    expect(tNavText).toContain('Reports')
    expect(tNavText).not.toContain('Registration')
    expect(tNavText).not.toContain('Arbiter')
    expect(tNavText).toContain('Live Standings')
    expect(tNavText).toContain('Current Round')
    expect(tNavText).not.toContain('Public Info')

    // Assert Narxoz logo shown in sidebar inside tournament
    await expect(page.locator('aside img[src="/narxoz.png"]')).toBeVisible()

    // Test dynamic RU / KZ switching inside tournament WITHOUT page reload
    await page.evaluate(() => {
      ;(window as any).__liveTree = 42
    })
    await page.getByRole('button', { name: 'RU', exact: true }).click()
    await expect(page.locator('aside nav')).toContainText('Участники')
    await page.getByRole('button', { name: 'KZ', exact: true }).click()
    await expect(page.locator('aside nav')).toContainText('Қатысушылар')
    await page.getByRole('button', { name: 'EN', exact: true }).click()
    expect(await page.evaluate(() => (window as any).__liveTree)).toBe(42)

    // Step 3: Import 20 participants via CSV (with sensitive Student ID to verify live-screen redaction)
    await page.locator('aside nav a[href="/tournament/participants"]').click()
    await expect(page).toHaveURL(/\/tournament\/participants/)
    const csvLines = ['Full Name,Gender,Rating,University,Faculty,Student ID']
    for (let i = 1; i <= 20; i++) {
      const gender = i <= 12 ? 'Male' : 'Female'
      csvLines.push(`Player ${String(i).padStart(2, '0')},${gender},${2050 - i * 20},Narxoz University,Business,SID-SECRET-${i}`)
    }
    const csvBuffer = Buffer.from(csvLines.join('\n'), 'utf8')
    await page.locator('input[type="file"][accept*=".csv"]').setInputFiles({
      name: 'players20.csv',
      mimeType: 'text/csv',
      buffer: csvBuffer,
    })
    await page.locator('.modal button.btn-primary').click()
    await expect(page.locator('[data-testid="participants-table"] tbody tr')).toHaveCount(20)

    // Step 4: Generate Round 1 (10 boards), enter all results, test Print Preview & 1-Page Current Round PDF Download
    await page.locator('aside nav a[href="/tournament/rounds"]').click()
    await expect(page).toHaveURL(/\/tournament\/rounds/)
    await page.getByTestId('generate-next-round-btn').click()
    await expect(page.locator('[data-testid="rounds-main-table"] tbody tr')).toHaveCount(10)

    // Enter results for all 10 boards (3 wins White, 5 draws, 2 wins Black)
    for (let b = 1; b <= 10; b++) {
      const resOpt = b <= 3 ? '1-0' : b <= 8 ? '0.5-0.5' : '0-1'
      await page.getByTestId(`board-${b}-res-${resOpt}`).click()
    }

    // Print Preview modal works
    await page.getByTestId('round-pdf-preview-btn').click()
    await expect(page.getByTestId('pdf-preview-modal')).toBeVisible()
    const iframeSrc = await page.locator('#curius-pdf-preview-frame').getAttribute('src')
    expect(iframeSrc).toMatch(/^blob:/)
    await page.locator('[data-testid="pdf-preview-modal"] button[aria-label="Close"]').click()

    // Download 1-page Current Round PDF
    const r1DownloadPromise = page.waitForEvent('download')
    await page.getByTestId('download-current-round-pdf-btn').click()
    const r1Download = await r1DownloadPromise
    const r1Path = testInfo.outputPath(r1Download.suggestedFilename())
    await r1Download.saveAs(r1Path)
    expect(await readDownloadedPdfHeader(r1Path)).toBe('%PDF-')

    // Generate Round 2 & inspect collapsible Arbiter & Pairing Audit Details
    await page.getByTestId('generate-next-round-btn').click()
    await expect(page.locator('body')).toContainText('2 / 7')
    await page.getByText('Arbiter & Pairing Audit Details').click()
    await expect(page.locator('body')).toContainText('Prev Score')

    // Step 5: Verify ONLY 3 Report Options on /tournament/reports + Download in EN & RU & KZ
    await page.locator('aside nav a[href="/tournament/reports"]').click()
    await expect(page.locator('[data-testid^="report-card-"]')).toHaveCount(3)
    await expect(page.getByTestId('report-card-narxoz')).toBeVisible()
    await expect(page.getByTestId('report-card-curius')).toBeVisible()
    await expect(page.getByTestId('report-card-printable')).toBeVisible()

    const narxozDlPromise = page.waitForEvent('download')
    await page.getByTestId('download-narxoz-report').click()
    const narxozDl = await narxozDlPromise
    const narxozPath = testInfo.outputPath(narxozDl.suggestedFilename())
    await narxozDl.saveAs(narxozPath)
    expect(await readDownloadedPdfHeader(narxozPath)).toBe('%PDF-')

    // Switch language to Kazakh and download Curius report
    await page.getByRole('button', { name: 'KZ', exact: true }).click()
    const curiusDlPromise = page.waitForEvent('download')
    await page.getByTestId('download-curius-report').click()
    const curiusDl = await curiusDlPromise
    const curiusPath = testInfo.outputPath(curiusDl.suggestedFilename())
    await curiusDl.saveAs(curiusPath)
    expect(await readDownloadedPdfHeader(curiusPath)).toBe('%PDF-')
    await page.getByRole('button', { name: 'EN', exact: true }).click()

    // Step 6: Template switching on /tournament/rules updates branding cleanly without data loss
    await page.locator('aside nav a[href="/tournament/rules"]').click()
    await page.getByTestId('template-option-curius').click()
    await expect(page.locator('aside img[src="/newlogo.png"]')).toBeVisible()
    await page.getByTestId('template-option-narxoz').click()
    await expect(page.locator('aside img[src="/narxoz.png"]')).toBeVisible()

    // Step 7: Live Windows for Individual Tournament + Zero PII + Live Sync on Result Update
    const liveStandings = await context.newPage()
    await liveStandings.goto(`/standings-window?tournamentId=${tId}`)
    await expect(liveStandings.locator('body')).toContainText('Narxoz Open E2E 2026')
    await expect(liveStandings.locator('body')).toContainText('Player 01')
    const liveBodyText = await liveStandings.locator('body').innerText()
    expect(liveBodyText).not.toContain('SID-SECRET')
    // Only 2 Live Window modes exist (Standings & Current Round)
    expect(liveBodyText).toContain('Live Standings')
    expect(liveBodyText).toContain('Current Round')
    expect(liveBodyText).not.toContain('Public Info')

    const liveRound = await context.newPage()
    await liveRound.goto(`/round-window?tournamentId=${tId}`)
    await expect(liveRound.locator('body')).toContainText('Round 2')
    await expect(liveRound.locator('body')).not.toContainText('SID-SECRET')

    // Update a Round 2 game on main page & verify Live Window updates cleanly on reload
    await page.locator('aside nav a[href="/tournament/rounds"]').click()
    await page.getByTestId('board-1-res-1-0').click()
    await liveRound.reload()
    await expect(liveRound.locator('body')).toContainText('1-0')
    await liveStandings.close()
    await liveRound.close()

    // Step 8: Create & verify Team Round Robin tournament + Team Live Window
    await page.goto('/tournaments')
    await page.getByTestId('create-tournament-btn').click()
    await page.getByTestId('wizard-template-curius').click()
    await page.fill('#wizard-name', 'Team League E2E')
    await page.getByTestId('wizard-type-select').selectOption('team')
    await page.getByTestId('wizard-format-select').selectOption('round_robin')
    const teamCheckboxes = page.locator('.modal input[type="checkbox"]')
    await teamCheckboxes.nth(0).check()
    await teamCheckboxes.nth(1).check()
    await page.getByTestId('wizard-submit-btn').click()

    const teamTid = await page.evaluate(() => localStorage.getItem('curius-active-workspace'))
    expect(teamTid).toBeTruthy()
    await page.locator('aside nav a[href="/tournament/rounds"]').click()
    await page.getByRole('button', { name: /Generate Schedule/i }).click()
    await expect(page.locator('body')).toContainText('Narxoz Knights')

    // Open Live Window for Team tournament and verify Team names render cleanly
    const teamLive = await context.newPage()
    await teamLive.goto(`/round-window?tournamentId=${teamTid}`)
    await expect(teamLive.locator('body')).toContainText('Team League E2E')
    await expect(teamLive.locator('body')).toContainText('Narxoz Knights')
    await expect(teamLive.locator('body')).toContainText('Almaty Rooks')
    await teamLive.close()

    // Step 9: Check Desktop (1440x900), Tablet (768x1024), Projector (1920x1080) in Light & Dark modes
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 768, height: 1024 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(vp)
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((th) => {
          localStorage.setItem('curius-theme', th)
          document.documentElement.setAttribute('data-theme', th)
        }, theme)
        await page.goto('/tournament/standings')
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        )
        expect(overflow).toBeLessThanOrEqual(4)
      }
    }

    expect(errors).toEqual([])
  })

  test('3. Bulk Add Players (Method A + B, edit, duplicate check, import) & Bulk Add Teams + Detail Views', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))

    await loginAsAdmin(page)

    // Bulk Add Players on /players
    await page.goto('/players')
    await page.getByTestId('players-page-bulk-add-btn').click()
    await expect(page.getByTestId('bulk-add-players-modal')).toBeVisible()

    await page.getByTestId('bulk-players-textarea').fill(
      [
        'Aigerim Nurlanova',
        'Kanat Kenisov\t12345\tMen\tNarxoz\tDMD\t4\t1500\tVerified',
        'Daniyar Smagulov 12346    Men    Narxoz    IT     1    1200    Pending',
        'Kanat Kenisov\t12345\tMen\tNarxoz\tDMD\t4\t1500\tVerified',
      ].join('\n')
    )
    await page.getByTestId('bulk-players-preview-btn').click()

    await expect(page.getByTestId('bulk-players-preview-table')).toBeVisible()
    await expect(page.getByTestId('bulk-players-valid-count')).toContainText('3')
    await expect(page.getByTestId('bulk-players-invalid-count')).toContainText('1')

    await page.getByTestId('bulk-players-import-btn').click()
    await expect(page.locator('body')).toContainText('Kanat Kenisov')
    await expect(page.locator('body')).toContainText('Daniyar Smagulov')
    await expect(page.locator('body')).toContainText('Aigerim Nurlanova')

    // Open Player Detail View
    await page.getByRole('button', { name: 'Kanat Kenisov' }).click()
    await expect(page.getByTestId('player-detail-modal')).toBeVisible()
    await expect(page.getByTestId('player-detail-modal')).toContainText('12345')
    await page.getByTestId('player-detail-modal').getByRole('button', { name: 'Close' }).click()

    // Bulk Add Teams on /teams (linking existing global player Kanat Kenisov + new members)
    await page.goto('/teams')
    await page.getByTestId('open-bulk-add-teams-btn').click()
    await expect(page.getByTestId('bulk-add-teams-modal')).toBeVisible()

    await page.getByTestId('bulk-teams-textarea').fill(
      [
        'Narxoz Eagles | NE | Kanat Kenisov, Player Two',
        'Almaty Falcons | AF | Player Three',
      ].join('\n')
    )
    await page.getByTestId('bulk-teams-preview-btn').click()
    await expect(page.getByTestId('bulk-teams-valid-count')).toContainText('2')
    await page.getByTestId('bulk-teams-import-btn').click()

    await expect(page.locator('body')).toContainText('Narxoz Eagles')
    await expect(page.locator('body')).toContainText('Almaty Falcons')

    // Create Tournament directly with inline Participants (checkbox + bulk paste matching + quick add)
    await page.goto('/tournaments')
    await page.getByTestId('create-tournament-btn').click()
    await page.fill('#wizard-name', 'Inline Participants Cup')
    await page.getByTestId('wizard-participants-toggle').click()

    // Select an existing participant from global DB via checkbox & Add Selected
    await page
      .locator('[data-testid="wizard-participants-section"] label', { hasText: 'Kanat Kenisov' })
      .locator('input[type="checkbox"]')
      .check()
    await page.getByTestId('wizard-add-selected-btn').click()

    // Inline Bulk Paste mixing existing Global DB player (Daniyar Smagulov) + new player
    await page.getByTestId('wizard-bulk-paste-toggle').click()
    await page.getByTestId('wizard-bulk-textarea').fill('Daniyar Smagulov\nInline Bulk New')
    await page.getByTestId('wizard-bulk-add-btn').click()

    // Quick add a new player inline without leaving the form
    await page.getByTestId('wizard-quick-name').fill('Inline Quick Player')
    await page.getByTestId('wizard-quick-add-btn').click()
    await expect(page.getByTestId('wizard-selected-list')).toContainText('Inline Quick Player')
    await expect(page.getByTestId('wizard-selected-list')).toContainText('Daniyar Smagulov')

    await page.getByTestId('wizard-submit-btn').click()
    await expect(page).toHaveURL(/\/tournament\/dashboard/)

    // Edit Tournament via Dashboard -> verify existing participants preserved and save cleanly
    await page.getByTestId('dashboard-edit-tournament-btn').click()
    await expect(page.getByTestId('wizard-participants-toggle')).toContainText('Participants (4)')
    await page.getByTestId('wizard-submit-btn').click()

    // Verify tournament participants page has all 4 assigned participants
    await page.locator('aside nav a[href="/tournament/participants"]').click()
    await expect(page.locator('[data-testid="participants-table"]')).toContainText('Inline Quick Player')
    await expect(page.locator('[data-testid="participants-table"] tbody tr')).toHaveCount(4)

    // Verify duplicate check when clicking Add New Player inside tournament
    await page.getByTestId('add-participant-btn').click()
    await page.locator('.modal input').first().fill('Kanat Kenisov')
    await page.getByTestId('participant-save-btn').click()
    await expect(page.locator('.modal .auth-error-banner')).toBeVisible()
    await page.locator('.modal').getByRole('button', { name: 'Cancel' }).click()

    // Add more existing global players from Tournament Participants page ("Add Existing Players")
    await page.getByTestId('add-existing-players-btn').click()
    await expect(page.getByTestId('existing-players-picker-modal')).toBeVisible()
    await page
      .locator('[data-testid="existing-players-picker-modal"] label', { hasText: 'Aigerim Nurlanova' })
      .locator('input[type="checkbox"]')
      .check()
    await page.getByTestId('confirm-add-existing-btn').click()
    await expect(page.locator('[data-testid="participants-table"] tbody tr')).toHaveCount(5)

    // Search & clear filter check on Tournament Participants
    await page.getByTestId('tournament-participants-search').fill('Inline Quick Player')
    await expect(page.locator('[data-testid="participants-table"] tbody tr')).toHaveCount(1)
    await page.getByTestId('tournament-participants-search').fill('')
    await expect(page.locator('[data-testid="participants-table"] tbody tr')).toHaveCount(5)

    // Remove one participant from tournament (does NOT delete from Global Players)
    await page.locator('[data-testid^="remove-participant-"]').first().click()
    await expect(page.locator('[data-testid="participants-table"] tbody tr')).toHaveCount(4)

    // Generate pairings directly from the 4 assigned tournament participants (2 boards)
    await page.locator('aside nav a[href="/tournament/rounds"]').click()
    await page.getByTestId('generate-next-round-btn').click()
    await expect(page.locator('[data-testid="rounds-main-table"] tbody tr')).toHaveCount(2)

    // Team Tournament Participants support check
    await page.locator('aside button').filter({ hasText: 'All Tournaments' }).click()
    await page.goto('/tournaments')
    await page.getByTestId('create-tournament-btn').click()
    await page.fill('#wizard-name', 'Team Participants Check')
    await page.getByTestId('wizard-type-select').selectOption('team')
    const teamBoxes = page.locator('.modal input[type="checkbox"]')
    await teamBoxes.nth(0).check()
    await teamBoxes.nth(1).check()
    await page.getByTestId('wizard-submit-btn').click()
    await page.locator('aside nav a[href="/tournament/participants"]').click()
    await expect(page.locator('body')).toContainText('Narxoz Eagles')
    await expect(page.locator('body')).toContainText('Almaty Falcons')
    await page.locator('[data-testid^="remove-team-"]').first().click()
    await expect(page.locator('[data-testid^="remove-team-"]')).toHaveCount(1)
    await page.getByTestId('add-existing-teams-btn').click()
    await page.locator('[data-testid="existing-teams-picker-modal"] input[type="checkbox"]').first().check()
    await page.getByTestId('confirm-add-existing-teams-btn').click()
    await expect(page.locator('[data-testid^="remove-team-"]')).toHaveCount(2)

    // Confirm all players remain intact & un-duplicated in Global Players directory
    await page.locator('aside button').filter({ hasText: 'All Tournaments' }).click()
    await page.goto('/players')
    await expect(page.locator('table tbody tr').filter({ hasText: 'Kanat Kenisov' })).toHaveCount(1)
    await expect(page.locator('body')).toContainText('Inline Quick Player')
    await expect(page.locator('body')).toContainText('Aigerim Nurlanova')
    expect(errors).toEqual([])
  })

  test('4. Live Windows QR code decodes via jsQR to non-localhost LAN URL, works on second phone context with PNG/SVG downloads & zero PII', async ({
    page,
    context,
    browser,
  }) => {
    const errors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    page.on('pageerror', (err) => errors.push(err.message))

    await loginAsAdmin(page)

    // Create a 6-player Individual Swiss tournament with sensitive studentId PII to audit redaction
    await page.goto('/players')
    await page.getByTestId('players-page-bulk-add-btn').click()
    await expect(page.getByTestId('bulk-add-players-modal')).toBeVisible()
    await page.getByTestId('bulk-players-textarea').fill(
      [
        'Malika Tursyn\tSID-SECRET-M1\tWomen\tNarxoz\tDMD\t2\t1850\tVerified',
        'Adilet Kenzhebay\tSID-SECRET-A2\tMen\tNarxoz\tIT\t3\t1820\tVerified',
        'Daniyar Smagulov\tSID-SECRET-D3\tMen\tNarxoz\tIT\t1\t1760\tVerified',
        'Amina Serik\tSID-SECRET-S4\tWomen\tNarxoz\tLaw\t2\t1710\tVerified',
        'Arman Kassymov\tSID-SECRET-K5\tMen\tNarxoz\tEcon\t4\t1650\tVerified',
        'Elena Kim\tSID-SECRET-E6\tWomen\tNarxoz\tDMD\t1\t1600\tVerified',
      ].join('\n')
    )
    await page.getByTestId('bulk-players-preview-btn').click()
    await expect(page.getByTestId('bulk-players-preview-table')).toBeVisible()
    await page.getByTestId('bulk-players-import-btn').click()

    await page.goto('/tournaments')
    await page.getByTestId('create-tournament-btn').click()
    await expect(page.getByTestId('tournament-wizard-modal')).toBeVisible()
    await page.fill('#wizard-name', 'QR & Spectator Swiss Audit')
    await page.getByTestId('wizard-template-narxoz').click()
    await page.getByTestId('wizard-type-select').selectOption('individual')
    await page.getByTestId('wizard-format-select').selectOption('swiss')
    await page.getByTestId('wizard-participants-toggle').click()
    for (const nm of ['Malika Tursyn', 'Adilet Kenzhebay', 'Daniyar Smagulov', 'Amina Serik', 'Arman Kassymov', 'Elena Kim']) {
      await page
        .locator('[data-testid="wizard-participants-section"] label', { hasText: nm })
        .locator('input[type="checkbox"]')
        .check()
    }
    await page.getByTestId('wizard-add-selected-btn').click()
    await page.getByTestId('wizard-submit-btn').click()

    // Verify top header compact metadata shows tournament info
    await expect(page.locator('.app-header')).toContainText('QR & Spectator Swiss Audit')

    // Read tournament ID from persisted workspace state
    const tId = await page.evaluate(() => {
      const raw = localStorage.getItem('curius-workspace-state')
      if (!raw) return ''
      const parsed = JSON.parse(raw)
      return (
        parsed.workspaces?.find((w: { tournament?: { name?: string; id?: string } }) => w.tournament?.name === 'QR & Spectator Swiss Audit')
          ?.tournament?.id ||
        parsed.activeWorkspaceId ||
        ''
      )
    })
    expect(tId).toBeTruthy()

    // Go to Rounds, generate Round 1, enter results including UNPLAYED on Board 3
    await page.locator('aside nav a[href="/tournament/rounds"]').click()
    await page.getByTestId('generate-next-round-btn').click()
    await expect(page.locator('[data-testid="rounds-main-table"] tbody tr')).toHaveCount(3)

    const b3White = (await page.locator('[data-testid="rounds-main-table"] tbody tr').nth(2).locator('td').nth(1).innerText()).trim()
    const b3Black = (await page.locator('[data-testid="rounds-main-table"] tbody tr').nth(2).locator('td').nth(2).innerText()).trim()

    await page.getByTestId('board-1-res-1-0').click()
    await page.getByTestId('board-2-res-0-1').click()
    await page.locator('[data-testid="rounds-main-table"] tbody tr').nth(2).locator('select').selectOption('UNPLAYED')

    // Generate Round 2 -> open arbiter audit details & verify UNPLAYED R1 pair does NOT rematch
    await page.getByTestId('generate-next-round-btn').click()
    await expect(page.locator('[data-testid="rounds-main-table"] tbody tr')).toHaveCount(3)
    const r2Rows = await page.locator('[data-testid="rounds-main-table"] tbody tr').allInnerTexts()
    const rematchedInR2 = r2Rows.some((txt) => txt.includes(b3White) && txt.includes(b3Black))
    expect(rematchedInR2).toBe(false)

    await page.getByTestId('toggle-arbiter-details').click()
    await expect(page.locator('body')).toContainText(/Pairing Reason|Причина жеребьёвки|Жеребе себебі/i)

    // Open Live Window and wait for LAN URL resolution & snapshot publication
    const liveWin = await context.newPage()
    liveWin.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    liveWin.on('pageerror', (err) => errors.push(err.message))

    await liveWin.goto(`/standings-window?tournamentId=${tId}`)
    await expect(liveWin.getByTestId('live-qr-card')).toBeVisible()
    await expect(liveWin.locator('[data-testid="qr-code-svg"] path').nth(1)).toHaveAttribute('d', /M\d+/)

    // Verify 72% table / 28% QR side-by-side layout on desktop (NOT stacked) & below-table on small screens
    const tableColBox = await liveWin.getByTestId('live-hall-table-column').boundingBox()
    const qrColBox = await liveWin.getByTestId('live-hall-qr-column').boundingBox()
    expect(tableColBox).not.toBeNull()
    expect(qrColBox).not.toBeNull()
    expect(qrColBox!.x).toBeGreaterThanOrEqual(tableColBox!.x + tableColBox!.width - 2)
    expect(Math.abs(qrColBox!.y - tableColBox!.y)).toBeLessThan(24)
    const widthRatio = tableColBox!.width / (tableColBox!.width + qrColBox!.width)
    expect(widthRatio).toBeGreaterThan(0.68)
    expect(widthRatio).toBeLessThan(0.76)

    // Test EN / KZ / RU language switching in Live Window header
    await liveWin.getByTestId('live-lang-ru').click()
    await expect(liveWin.getByTestId('live-standings-table-card')).toContainText('Общая таблица')
    await liveWin.getByTestId('live-lang-kz').click()
    await expect(liveWin.getByTestId('live-standings-table-card')).toContainText('Жалпы кесте')
    await liveWin.getByTestId('live-lang-en').click()

    // Responsive check: on <=960px screen, QR moves cleanly below the table with no overflow
    await liveWin.setViewportSize({ width: 768, height: 1024 })
    const smallTableBox = await liveWin.getByTestId('live-hall-table-column').boundingBox()
    const smallQrBox = await liveWin.getByTestId('live-hall-qr-column').boundingBox()
    expect(smallQrBox!.y).toBeGreaterThanOrEqual(smallTableBox!.y + smallTableBox!.height - 2)
    const liveOverflow = await liveWin.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(liveOverflow).toBeLessThanOrEqual(4)
    await liveWin.setViewportSize({ width: 1440, height: 900 })

    // Confirm resolved QR URL points to reachable LAN IP (not localhost/127.0.0.1), uses short /s/CODE format with NO hash bloat
    await expect(liveWin.getByTestId('qr-resolved-url')).not.toContainText(/localhost|127\.0\.0\.1|#/)
    await expect(liveWin.getByTestId('live-qr-card')).toContainText(/Cloud DB Synced/i)
    const qrUrlDisplayed = (await liveWin.getByTestId('qr-resolved-url').innerText()).trim()
    expect(qrUrlDisplayed).toMatch(/\/s\/[A-Z0-9]{6}$/)
    expect(qrUrlDisplayed).not.toContain(tId)
    const tCode = qrUrlDisplayed.split('/s/')[1]

    // Verify SVG download produces valid SVG XML
    const [svgDl] = await Promise.all([
      liveWin.waitForEvent('download'),
      liveWin.getByTestId('qr-download-svg-btn').click(),
    ])
    const svgPath = await svgDl.path()
    expect(svgDl.suggestedFilename()).toMatch(/\.svg$/)
    const svgContent = fs.readFileSync(svgPath!, 'utf8')
    expect(svgContent).toContain('<svg')
    expect(svgContent).toContain('<path')

    // Verify PNG download AND actually decode the PNG image pixels with jsQR camera decoder!
    const [pngDl] = await Promise.all([
      liveWin.waitForEvent('download'),
      liveWin.getByTestId('qr-download-png-btn').click(),
    ])
    const pngPath = await pngDl.path()
    expect(pngDl.suggestedFilename()).toMatch(/\.png$/)
    const pngParsed = PNG.sync.read(fs.readFileSync(pngPath!))
    expect(pngParsed.width).toBeGreaterThanOrEqual(256)
    const decodedQr = jsQR(new Uint8ClampedArray(pngParsed.data), pngParsed.width, pngParsed.height)
    expect(decodedQr).not.toBeNull()
    expect(decodedQr!.data).toBe(qrUrlDisplayed)

    await liveWin.close()

    // Simulate a COMPLETELY SEPARATE mobile phone (empty localStorage, zero auth, mobile UA, iPhone size)
    // opening the EXACT short LAN URL decoded from the downloaded QR PNG!
    const phoneContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    })
    const phonePage = await phoneContext.newPage()
    phonePage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    phonePage.on('pageerror', (err) => errors.push(err.message))

    await phonePage.goto(decodedQr!.data)
    await expect(phonePage.getByTestId('spectator-page')).toBeVisible()
    // Portal 2.0 landing view shows search hero + Top 3 podium instead of full table
    await expect(phonePage.getByTestId('spectator-landing-hero')).toBeVisible()
    await expect(phonePage.getByTestId('spectator-top3-podium')).toBeVisible()
    await expect(phonePage.getByTestId('spectator-player-profile')).not.toBeVisible()

    // Verify public API returns sanitized JSON without internal UUIDs or PII
    const apiRes = await phoneContext.request.get(`${new URL(decodedQr!.data).origin}/api/public/t/${tCode}`)
    expect(apiRes.status()).toBe(200)
    const apiJson = await apiRes.text()
    expect(apiJson).not.toContain(tId)
    expect(apiJson).not.toContain('SID-SECRET')

    // Verify zero PII in empty-localStorage phone session
    const phoneText = await phonePage.locator('body').innerText()
    expect(phoneText).not.toContain('SID-SECRET')
    expect(phoneText).toContain('QR & Spectator Swiss Audit')

    // Survives page refresh cleanly on landing view (/s/:code)
    await phonePage.reload()
    await expect(phonePage.getByTestId('spectator-landing-hero')).toBeVisible()
    await expect(phonePage.locator('body')).toContainText('QR & Spectator Swiss Audit')

    // Partial & reversed-order search -> open dedicated Player Profile (/s/:code/p/:playerCode)
    await phonePage.getByTestId('spectator-search-input').fill('Tursyn Malika')
    const malikaBtn = phonePage.locator('[data-testid^="spectator-player-btn-"]').first()
    const malikaTestId = await malikaBtn.getAttribute('data-testid')
    const malikaCode = malikaTestId!.replace('spectator-player-btn-', '')
    expect(malikaCode).toMatch(/^[A-Z0-9]{6}$/)
    await malikaBtn.click()
    await expect(phonePage.getByTestId('spectator-player-profile')).toContainText('Malika Tursyn')
    await expect(phonePage.getByTestId('spectator-kpi-grid')).toBeVisible()
    await expect(phonePage.getByTestId('spectator-charts-section')).toBeVisible()
    await expect(phonePage.getByTestId('why-this-position-card')).toBeVisible()
    await expect(phonePage.getByTestId('spectator-history-table')).toBeVisible()

    // Expand round history accordion card
    const firstRoundToggle = phonePage.locator('[data-testid^="round-history-toggle-"]').first()
    await firstRoundToggle.click()
    await expect(phonePage.locator('[data-testid^="round-history-details-"].open').first()).toBeVisible()

    // Switch to Standings ("Find my position") and Compare (Head-to-Head) views
    await phonePage.getByTestId('spectator-tab-standings').click()
    await expect(phonePage.getByTestId('spectator-standings-view')).toBeVisible()
    await expect(phonePage.getByTestId('find-my-position-btn')).toBeVisible()
    await phonePage.getByTestId('spectator-tab-compare').click()
    await expect(phonePage.getByTestId('spectator-compare-view')).toBeVisible()
    await expect(phonePage.getByTestId('compare-head-to-head')).toBeVisible()
    await phonePage.getByTestId('spectator-tab-profile').click()

    // Direct Player QR toggle
    await phonePage.getByTestId('player-qr-toggle-btn').click()
    await expect(phonePage.getByTestId('player-direct-qr-panel')).toBeVisible()
    await expect(phonePage.getByTestId('player-qr-short-url')).toContainText(`/s/${tCode}/p/${malikaCode}`)

    // Direct incognito route access (/s/CODE/p/PLAYER_CODE)
    const lanOrigin = new URL(decodedQr!.data).origin
    await phonePage.goto(`${lanOrigin}/s/${encodeURIComponent(tCode)}/p/${encodeURIComponent(malikaCode)}`)
    await expect(phonePage.getByTestId('spectator-player-profile')).toContainText('Malika Tursyn')

    // Language switch & viewport overflow verification on narrow mobile (320px, 390px, 430px) & desktop
    await phonePage.getByRole('button', { name: 'RU', exact: true }).click()
    await expect(phonePage.locator('body')).toContainText('Публичная статистика игроков')
    await phonePage.getByRole('button', { name: 'KZ', exact: true }).click()
    await expect(phonePage.locator('body')).toContainText('Ойыншылар статистикасы порталы')
    await phonePage.getByRole('button', { name: 'EN', exact: true }).click()

    for (const vp of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 1280, height: 800 },
    ]) {
      await phonePage.setViewportSize(vp)
      const overflow = await phonePage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `Viewport ${vp.width}x${vp.height} horizontal overflow`).toBeLessThanOrEqual(4)
    }

    await phoneContext.close()
    expect(errors).toEqual([])
  })
})
