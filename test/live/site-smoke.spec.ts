import { expect, test } from '@playwright/test'

declare const process: { env: Record<string, string | undefined> }

const staging = (process.env.LIVE_STAGING_URL ?? 'https://restaurant-simulation-app-staging.sampleslice.workers.dev').replace(/\/$/, '')
const presentation = (process.env.LIVE_PRESENTATION_URL ?? 'https://sampleslice-presentation.sampleslice.workers.dev').replace(/\/$/, '')

test.describe('deployed SampleSlice smoke tests', () => {
  test('staging login page is available and offers Demo Mode', async ({ page }) => {
    const response = await page.goto(`${staging}/login`, { waitUntil: 'domcontentloaded' })
    expect(response, `Staging login page was unreachable: ${staging}/login`).not.toBeNull()
    expect(response?.ok(), `Staging login returned HTTP ${response?.status()}`).toBeTruthy()
    await expect(page.getByRole('img', { name: 'Sample Slice' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
    await expect(page.getByLabel('Email')).toBeVisible()
    await expect(page.getByLabel('Password')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Try Demo Mode' })).toBeVisible()
  })

  test('public Demo Mode supports student navigation without professor controls', async ({ page }) => {
    const response = await page.goto(`${staging}/demo`, { waitUntil: 'domcontentloaded' })
    expect(response, `Demo Mode was unreachable: ${staging}/demo`).not.toBeNull()
    expect(response?.ok(), `Demo Mode returned HTTP ${response?.status()}`).toBeTruthy()
    await expect(page).toHaveURL(/\/demo\/student\/results$/)
    await expect(page.getByRole('navigation', { name: 'Student navigation' })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Results/i })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Leaderboard' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Decisions' })).toBeVisible()
    await expect(page.getByText('RFI Generation')).toHaveCount(0)
    await expect(page.getByText('FR.LST Import')).toHaveCount(0)

    await page.getByRole('link', { name: 'Leaderboard' }).click()
    await expect(page).toHaveURL(/\/demo\/student\/leaderboard$/)
    await expect(page.getByRole('heading', { name: 'Team Leaderboard' })).toBeVisible()

    await page.getByRole('link', { name: 'Decisions' }).click()
    await expect(page).toHaveURL(/\/demo\/student\/decisions$/)
    await expect(page.getByRole('heading', { name: /Decisions/i })).toBeVisible()
  })

  test('protected professor path redirects an anonymous visitor to login', async ({ page }) => {
    await page.goto(`${staging}/professor/rfi`, { waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  })

  test('presentation login page and published-results API are healthy', async ({ page, request }) => {
    const login = await page.goto(`${presentation}/login`, { waitUntil: 'domcontentloaded' })
    expect(login, `Presentation login page was unreachable: ${presentation}/login`).not.toBeNull()
    expect(login?.ok(), `Presentation login returned HTTP ${login?.status()}`).toBeTruthy()
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
    await expect(page.getByLabel('Email')).toBeVisible()
    await expect(page.getByLabel('Password')).toBeVisible()

    const response = await request.get(`${presentation}/api/public/published-results`)
    expect(response.status(), `Published-results API returned HTTP ${response.status()}`).toBe(200)
    const body: unknown = await response.json()
    expect(body).toEqual(expect.objectContaining({ rounds: expect.any(Array) }))
    const rounds = (body as { rounds: unknown[] }).rounds
    expect(rounds.length, 'Published-results API returned no published rounds.').toBeGreaterThan(0)
    for (const round of rounds) {
      expect(round).toEqual(expect.objectContaining({ round: expect.any(Number), metrics: expect.any(Object), menu: expect.any(Array), teams: expect.any(Array) }))
      const teams = (round as { teams: unknown[] }).teams
      expect(teams).toHaveLength(5)
    }
    const serialized = JSON.stringify(body).toLowerCase()
    for (const sensitiveName of ['passwordhash', 'password', 'tokenhash', 'reset token', 'authorization']) {
      expect(serialized, `Published-results API exposed sensitive field name: ${sensitiveName}`).not.toContain(sensitiveName)
    }
  })
})
