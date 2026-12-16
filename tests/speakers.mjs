import assert from 'node:assert/strict'

export async function observeStage(page) {
  await page.evaluate(async () => {
    if (window.studioView) return
    const module = performance
      .getEntriesByType('resource')
      .find(({ name }) => new URL(name).pathname === '/src/cues.ts')
    const { ShowLights } = await import(module?.name ?? '/src/cues.ts')
    const update = ShowLights.prototype.update
    ShowLights.prototype.update = function (...args) {
      update.apply(this, args)
      ShowLights.prototype.update = update
      window.studioView = args[4]
    }
  })
  await page.waitForFunction(() => !!window.studioView)
}

// Read the actual scene after projection. The shadow plane intentionally
// extends beyond the box, so only measure the enclosure, grille and foot.
export async function checkSpeakers(page, label) {
  await observeStage(page)
  const boxes = await page.evaluate(async () => {
    const { stage, camera, canvas } = window.studioView
    const viewport = canvas.getBoundingClientRect()
    const video = document.querySelector('#ytstage').getBoundingClientRect()
    const bounds = []
    stage.root.traverseVisible((group) => {
      if (!group.name.startsWith('speaker-')) return
      const x = [],
        y = []
      for (const mesh of group.children.slice(0, 3)) {
        mesh.geometry.computeBoundingBox()
        const { min, max } = mesh.geometry.boundingBox
        for (const a of [min.x, max.x])
          for (const b of [min.y, max.y])
            for (const c of [min.z, max.z]) {
              const p = min.clone().set(a, b, c).applyMatrix4(mesh.matrixWorld).project(camera)
              x.push(viewport.left + ((1 + p.x) * viewport.width) / 2)
              y.push(viewport.top + ((1 - p.y) * viewport.height) / 2)
            }
      }
      bounds.push({
        name: group.name,
        left: Math.min(...x),
        right: Math.max(...x),
        top: Math.min(...y),
        bottom: Math.max(...y),
      })
    })
    return {
      speakers: bounds.sort((a, b) => a.left - b.left),
      left: video.left,
      right: video.right,
      low: viewport.left,
      high: viewport.right,
      tools: [...document.querySelectorAll('.tools, #login, #cheers, #transport, .views')].map((x) =>
        x.getBoundingClientRect().toJSON(),
      ),
    }
  })
  const { speakers, left, right, low, high, tools } = boxes
  assert.equal(speakers.length, 4, label + ' has two full pairs')
  const [a, b, c, d] = speakers
  assert.ok(
    low < a.left &&
      a.right < b.left &&
      b.right < left &&
      right < c.left &&
      c.right < d.left &&
      d.right < high,
    label + ' clipped or overlapping speakers ' + JSON.stringify(boxes),
  )
  for (const [one, two] of [
    [a, d],
    [b, c],
  ]) {
    const sum = (one.left + one.right + two.left + two.right) * 0.5
    assert.ok(
      Math.abs(sum - left - right) < Math.max(2, (one.right - one.left) * 0.06),
      label + ' left/right balance ' + JSON.stringify(speakers),
    )
  }
  for (const seat of speakers)
    for (const tool of tools) {
      const dx = Math.min(tool.right, seat.right) - Math.max(tool.left, seat.left)
      const dy = Math.min(tool.bottom, seat.bottom) - Math.max(tool.top, seat.top)
      assert.ok(dx < 1 || dy < 1, label + ' speaker behind toolbar ' + JSON.stringify({ seat, tool }))
    }
}
