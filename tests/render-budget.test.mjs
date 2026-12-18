import test from 'node:test'
import assert from 'node:assert/strict'
import { RenderBudget } from '../src/render-budget.ts'

test('sustained slow frames lower quality in steps and stable frames restore it', () => {
  const budget = new RenderBudget()
  const run = (frames, ms) => {
    for (let i = 0; i < frames; i++) budget.sample(ms)
  }
  run(8, 75)
  budget.sample(3000)
  run(120, 33)
  assert.equal(budget.scale, 1)
  run(22, 50)
  assert.equal(budget.scale, 0.85)
  run(50, 50)
  assert.equal(budget.scale, 0.72)
  run(499, 20)
  assert.equal(budget.scale, 0.72)
  run(1, 20)
  assert.equal(budget.scale, 0.85)
  run(500, 20)
  assert.equal(budget.scale, 1)
})
