import { expect, test } from '@playwright/test'

test('keyboard and pointer move the point on the coordinate graph', async ({ page }) => {
  await page.goto('/iframe.html?id=math-coordinate-graph--perpendicular-lines&viewMode=story')
  const point = page.getByRole('application', { name: /^Point P at/ })
  await expect(point).toHaveAttribute('data-point-x', '6')
  await point.press('ArrowRight')
  await expect(point).toHaveAttribute('data-point-x', '7')
  const box = await point.boundingBox()
  if (!box) throw new Error('The graph point is not visible')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 56, y - 30, { steps: 8 })
  await page.mouse.up()
  await expect(point).not.toHaveAttribute('data-point-x', '7')
})

test('the drawing workspace commits and undoes a pointer stroke', async ({ page }) => {
  await page.goto('/iframe.html?id=drawing-workspace--grid-paper&viewMode=story')
  const canvas = page.locator('.sx-draw-canvas')
  await expect(canvas).toBeVisible()
  const rect = await canvas.boundingBox()
  if (!rect) throw new Error('Drawing canvas is not visible')
  await page.mouse.move(rect.x + 70, rect.y + 120)
  await page.mouse.down()
  await page.mouse.move(rect.x + 210, rect.y + 210, { steps: 12 })
  await page.mouse.up()
  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  await expect(undo).toBeEnabled()
  await undo.click()
  await expect(undo).toBeDisabled()
})

test('the workspace rasterizes a themed drawing to a HiDPI PNG', async ({ page }) => {
  await page.goto('/iframe.html?id=drawing-workspace--export-png&viewMode=story&args=gridSpacing:0')
  const canvas = page.locator('.sx-draw-canvas')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('Drawing canvas is not visible')
  await page.mouse.move(box.x + 70, box.y + 120)
  await page.mouse.down()
  await page.mouse.move(box.x + 210, box.y + 210, { steps: 8 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Preview PNG' }).click()
  const preview = page.getByRole('img', { name: 'PNG export preview' })
  await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(640)
  expect(await preview.evaluate((image: HTMLImageElement) => image.naturalHeight)).toBe(480)
  const hasInk = await preview.evaluate(async (image: HTMLImageElement) => {
    const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight)
    const ctx = canvas.getContext('2d')
    if (!ctx) return false
    ctx.drawImage(image, 0, 0)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    return pixels.some((value, index) => index % 4 === 0 && value === 20 && pixels[index + 1] === 20 && pixels[index + 2] === 20)
  })
  expect(hasInk).toBe(true)
})
