import { expect, test, type Locator } from '@playwright/test'

async function mediaState(video: Locator) {
  return video.evaluate((element: HTMLVideoElement) => ({
    src: element.currentSrc,
    time: element.currentTime,
    ready: element.readyState > 0,
    paused: element.paused,
    rate: element.playbackRate,
  }))
}

test('a theme change keeps the position, playback rate, and playing or paused state', async ({ page }) => {
  await page.goto('/iframe.html?id=learning-walkthrough--manim-walkthrough&viewMode=story')
  const video = page.locator('video')
  await expect.poll(async () => (await mediaState(video)).ready).toBe(true)
  const lightSource = (await mediaState(video)).src
  await page.getByRole('button', { name: 'Playback speed 1x' }).click()
  await video.evaluate((element: HTMLVideoElement) => { element.currentTime = 6 })
  await page.getByRole('button', { name: 'Play video', exact: true }).click()
  await expect.poll(async () => (await mediaState(video)).paused).toBe(false)
  await expect.poll(async () => (await mediaState(video)).time).toBeGreaterThan(6)

  await page.locator('html').evaluate(node => node.setAttribute('data-theme', 'dark'))
  await expect.poll(async () => {
    const state = await mediaState(video)
    return state.ready && !state.paused && state.src !== lightSource && state.rate === 1.25
  }).toBe(true)
  expect((await mediaState(video)).time).toBeGreaterThan(6)
  expect((await mediaState(video)).time).toBeLessThan(12)

  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const pausedAt = (await mediaState(video)).time
  await page.locator('html').evaluate(node => node.setAttribute('data-theme', 'light'))
  await expect.poll(async () => {
    const state = await mediaState(video)
    return state.ready && state.src === lightSource && state.paused && state.rate === 1.25
  }).toBe(true)
  expect((await mediaState(video)).time).toBeCloseTo(pausedAt, 1)
})

test('the walkthrough video and controls work after closing its text summary', async ({ page }) => {
  await page.goto('/iframe.html?id=learning-walkthrough--manim-walkthrough&viewMode=story&globals=surface:embed')
  const video = page.locator('video')
  await expect.poll(async () => (await mediaState(video)).ready).toBe(true)
  await page.getByRole('button', { name: 'Summary' }).click()
  await expect(page.getByText('For every unit to the right, the line drops three units.')).toBeVisible()
  await expect(video).toHaveCount(0)
  await page.getByRole('button', { name: 'Video', exact: true }).click()
  await expect.poll(async () => (await mediaState(video)).ready).toBe(true)
  await page.getByRole('button', { name: 'Play video', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await expect.poll(async () => (await mediaState(video)).time).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Next step' }).click()
  await expect(page.getByText('Turn 90 degrees', { exact: true })).toBeVisible()
  await expect.poll(async () => (await mediaState(video)).time).toBeGreaterThanOrEqual(13.95)
})
