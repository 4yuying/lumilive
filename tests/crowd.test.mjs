import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera } from 'three'
import { audienceLayout, createCrowd } from '../src/crowd.ts'
import { houseBeams } from '../src/house-beams.ts'
import { ShowLights } from '../src/cues.ts'

const layout = audienceLayout()
const rows = Map.groupBy(layout, (seat) => seat.row)

test('The denser floor keeps the row directly in front of every viewer visible', () => {
  const crowd = createCrowd(houseBeams(new ShowLights()))
  const arm = crowd.root.children[1].geometry
  assert.ok(rows.size >= 33)
  for (const number of [1, 32, 120, 240]) {
    const viewer = crowd.getPosition(number)
    const { row } = layout.find((p) => p.x === viewer.x && p.z === viewer.z)
    crowd.setViewer(number)
    crowd.update(0, new ShowLights(), false, undefined, 8)
    assert.equal(arm.instanceCount, layout.filter((p) => p.row < row).length)
    const near = layout.filter((p) => p.z < viewer.z && p.row < row && viewer.z - p.z < 2.4)
    assert.ok(new Set(near.map((p) => p.row)).size >= 4, 'four waving rows within 2.4 metres')
  }
})

test('Two-stick fans share their colour, free both hands for applause and yield to real guests', () => {
  const lights = new ShowLights()
  const crowd = createCrowd(houseBeams(lights))
  const [, arm, other, glow, otherGlow] = crowd.root.children
  const camera = new PerspectiveCamera(70, 2, 0.12, 90)
  camera.position.set(0, 1, 19)
  const draw = () => crowd.update(0, lights, false, camera, 8)
  draw()
  const count = other.geometry.instanceCount
  const grip = arm.geometry.drawRange.count
  assert.ok(count > 0 && count < arm.geometry.instanceCount)
  assert.equal(otherGlow.geometry.instanceCount, count)
  for (const mesh of [other, glow, otherGlow]) {
    assert.equal(mesh.geometry.attributes.stick, arm.geometry.attributes.stick)
  }

  // The camera doesn't move, so clapping must also work with a cached frustum.
  lights.applause = 1
  draw()
  assert.equal(other.geometry.instanceCount, arm.geometry.instanceCount)
  assert.ok(other.geometry.drawRange.count > grip)
  assert.ok(!glow.visible && !otherGlow.visible)
  lights.applause = 0
  draw()
  assert.equal(other.geometry.instanceCount, count)
  assert.equal(other.geometry.drawRange.count, grip)
  assert.ok(glow.visible && otherGlow.visible)

  crowd.setMembers(Array.from({ length: 12 }, (_, i) => ({ seat: i + 1, color: '#73f7ce' })))
  draw()
  const { stick } = arm.geometry.attributes
  assert.ok(other.geometry.instanceCount < count)
  let members = 0
  for (let i = 0; i < arm.geometry.instanceCount; i++) {
    if (stick.getW(i) <= 1) continue
    assert.ok(i >= other.geometry.instanceCount)
    members++
  }
  assert.equal(members, 12)
})

// The offset from one seat to another, in the first seat's own turned and scaled frame.
function local(from, to) {
  const [dx, dz] = [to.x - from.x, to.z - from.z]
  const [c, s] = [Math.cos(from.yaw), Math.sin(from.yaw)]
  return [(c * dx + s * dz) / from.scale, (c * dz - s * dx) / from.scale]
}

test('Light-stick arms never face each other across a narrow gap in the same row', () => {
  let narrow = 0
  for (const line of rows.values()) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [left, right] = [line[i], line[i + 1]]
      assert.ok(right.x > left.x, 'each row runs from left to right')
      if (right.x - left.x >= 0.55) continue
      narrow++
      assert.ok(
        left.side < 0 || right.side > 0,
        `seats ${left.x.toFixed(2)} and ${right.x.toFixed(2)} in row ${left.row}`,
      )
    }
  }
  // The rule only matters while the house still has tight pairs to separate.
  assert.ok(narrow > 200, `${narrow} narrow pairs`)
  const right = layout.filter((seat) => seat.side > 0).length / layout.length
  assert.ok(right > 0.55 && right < 0.7, `${(right * 100).toFixed(0)}% hold the light in the right hand`)
})

test('Every arm knows where its nearest neighbours sit beside, ahead and behind', () => {
  for (const [row, line] of rows) {
    for (const [i, seat] of line.entries()) {
      const near = (other) => Math.abs(other.x - seat.x) < 0.7
      const ahead = rows.get(row - 1)?.filter(near) ?? []
      const behind = rows.get(row + 1)?.filter(near) ?? []
      const expected = [
        line[i + 1],
        line[i - 1],
        ahead.find((other) => other.x >= seat.x),
        ahead.findLast((other) => other.x < seat.x),
        behind.find((other) => other.x >= seat.x),
        behind.findLast((other) => other.x < seat.x),
      ]
      for (const [k, other] of expected.entries()) {
        const offset = seat.lanes.slice(k * 2, k * 2 + 2)
        if (!other) {
          assert.deepEqual(offset, [0, 0])
          continue
        }
        const [x, z] = local(seat, other)
        assert.ok(Math.abs(offset[0] - x) < 1e-9 && Math.abs(offset[1] - z) < 1e-9)
        // Each neighbour sits on the side its slot names, in the seat's own frame.
        // Seats far out on the wings turn so far towards the stage that the
        // rows ahead and behind fall to the side instead.
        if (k < 2) assert.equal(Math.sign(x), k === 0 ? 1 : -1)
        else if (Math.abs(seat.yaw) < 0.6) assert.equal(Math.sign(z), k < 4 ? -1 : 1)
      }
    }
  }
})

test('The arm passes read each seat and its neighbours from one instance record', () => {
  const crowd = createCrowd(houseBeams(new ShowLights()))
  const [body, arm] = crowd.root.children
  const { seat, traits, beside, ahead, behind } = arm.geometry.attributes
  assert.equal(body.geometry.attributes.seat.data, beside.data)
  assert.equal(beside.data.stride, 26)
  assert.equal(arm.geometry.instanceCount, layout.length)
  for (const i of [0, 700, layout.length - 1]) {
    const expected = layout[i]
    assert.ok(Math.abs(seat.getX(i) - expected.x) < 1e-6 && Math.abs(seat.getZ(i) - expected.z) < 1e-6)
    assert.equal(traits.getZ(i), expected.side)
    const lanes = [beside, ahead, behind].flatMap((attribute) => [
      attribute.getX(i),
      attribute.getY(i),
      attribute.getZ(i),
      attribute.getW(i),
    ])
    lanes.forEach((value, k) => assert.ok(Math.abs(value - expected.lanes[k]) < 1e-6))
  }
  // Only the arm passes avoid neighbours. The body pass draws without the offsets.
  assert.match(arm.material.vertexShader, /attribute vec4 beside;/)
  assert.ok(arm.material.defines.ARM && !body.material.defines.ARM)
})

test('compact crowd keeps all seats and tube triangles and restores the original mesh', () => {
  const lights = new ShowLights()
  const crowd = createCrowd(houseBeams(lights))
  const [body, arm, other] = crowd.root.children.map((mesh) => mesh.geometry)
  const draw = () => crowd.update(0, lights, false, undefined, 8)
  draw()
  const original = [body, arm].map((g) => g.index.array.slice())
  const tubes = () => arm.index.array.slice(0, arm.drawRange.count).filter((i) => arm.attributes.part.getX(i) === 4)
  const before = tubes()
  crowd.setCompact(true)
  draw()
  assert.equal(body.instanceCount, layout.length)
  assert.equal(arm.instanceCount, layout.length)
  assert.ok(body.drawRange.count < original[0].length * 0.7)
  assert.deepEqual(tubes(), before)
  const grip = arm.drawRange.count
  lights.applause = 1
  draw()
  assert.ok(arm.drawRange.count > grip)
  assert.equal(other.drawRange.count, arm.drawRange.count)
  crowd.setCompact(false)
  draw()
  assert.deepEqual(body.index.array, original[0])
  assert.deepEqual(arm.index.array, original[1])
})
