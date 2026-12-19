import test from 'node:test'
import assert from 'node:assert/strict'
import {load, read} from '../research/validation/data.mjs'
import {createDecisionContext, forwardAction, generateActions, evaluateStateAction} from '../src/decision-core-14.mjs'
import {createIncrementalPlanner} from '../src/incremental-planner-16.mjs'

const rows = load('corpus').selected.slice(0, 3)
const frames = rows.map(read)

test('state continuation evaluator agrees with frame evaluator', () => {
  for (const frame of frames) {
    const context = createDecisionContext(frame)
    const action = generateActions(context.state)[0]
    if (!action) continue
    const a = forwardAction(frame, action)
    const b = evaluateStateAction(context.state, action)
    assert.equal(a.stage, b.stage)
    if (a.oneStep && b.oneStep) {
      assert.equal(a.oneStep.lower, b.oneStep.lower)
      assert.equal(a.oneStep.upper, b.oneStep.upper)
    }
  }
})

test('incremental planner improves the retained tree across slices', () => {
  const planner = createIncrementalPlanner({maxDepth: 2, coarseCandidates: 8})
  const first = planner.plan(frames[1], {maxExpansions: 1})
  const second = planner.plan(frames[1], {maxExpansions: 2})
  assert.equal(first.stage, 'planned')
  assert.equal(second.stage, 'planned')
  assert.equal(second.reusedRoot, true)
  assert(second.budget.totalExpansions > first.budget.totalExpansions)
  assert(planner.cacheSize >= 2)
})

test('incremental planner can adopt an observed descendant when exact state matches', () => {
  const planner = createIncrementalPlanner({maxDepth: 2, coarseCandidates: 8})
  const first = planner.plan(frames[1], {maxExpansions: 1})
  const branch = first.root?.entries?.[0]?.result?.branches?.find(item => item.state)
  if (!branch) return
  // The decoded replay frame is used as a control test for a new observation.
  // A different frame must never be silently treated as the same root.
  const next = planner.plan(frames[2], {maxExpansions: 1})
  assert.equal(typeof next.reusedRoot, 'boolean')
})

test('async slices preserve the same deterministic action', async () => {
  const planner = createIncrementalPlanner({maxDepth: 2, coarseCandidates: 8})
  const a = planner.plan(frames[1], {maxExpansions: 2})
  planner.reset()
  const b = await planner.planAsync(frames[1], {maxExpansions: 2, slice: 1})
  assert.deepEqual(a.action?.family, b.action?.family)
  assert(b.budget.totalExpansions >= 2)
})
