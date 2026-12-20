import test from 'node:test'
import assert from 'node:assert/strict'
import {load, read} from '../research/validation/data.mjs'
import {createDecisionContext, forwardAction, generateActions, evaluateStateAction} from '../src/decision-core-14.mjs'
import {createIncrementalPlanner, stateKey, continuationKey} from '../src/incremental-planner-16.mjs'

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

test('relative time is irrelevant to physical matching but no simulated root is adopted', () => {
  const planner=createIncrementalPlanner()
  const first=planner.plan(frames[1],{maxExpansions:1})
  const measured=first.root.state
  const shifted={...measured,time:15}
  assert.equal(continuationKey(measured),continuationKey(shifted))
  assert.notEqual(stateKey(measured),stateKey(shifted))
  const f=frames[1],players=f.players.slice()
  players[f.selected]={...players[f.selected],energy:players[f.selected].energy-1}
  const next=planner.plan({...f,players},{maxExpansions:0})
  assert.equal(next.reusedRoot,false)
  assert.equal(next.root.parent,null)
  assert.equal(next.root.entries.length,0)
  assert.equal(next.root.state.time,0)
  assert.equal(first.root.entries.length,1)
})

test('async slices preserve the same deterministic action', async () => {
  const planner = createIncrementalPlanner({maxDepth: 2, coarseCandidates: 8})
  const a = planner.plan(frames[1], {maxExpansions: 2})
  planner.reset()
  const b = await planner.planAsync(frames[1], {maxExpansions: 2, slice: 1})
  assert.deepEqual(a.action?.family, b.action?.family)
  assert(b.budget.totalExpansions >= 2)
})

test('root probes alternatives and receives descendant updates', () => {
  const planner = createIncrementalPlanner({maxDepth: 2, coarseCandidates: 8, rootBreadth: 3})
  planner.plan(frames[1], {maxExpansions: 3})
  assert(planner.root.entries.length >= 3)
  const before = JSON.stringify(planner.root.bestValue)
  const result = planner.plan(frames[1], {maxExpansions: 4})
  assert.deepEqual(result.value, planner.root.bestValue)
  assert.deepEqual(planner.root.bestValue, planner.root.bestEntry.value)
  assert.equal(typeof before, 'string')
})

test('branch states are private and state identity includes the clock', () => {
  const planner = createIncrementalPlanner({maxDepth: 2, coarseCandidates: 8})
  planner.plan(frames[1], {maxExpansions: 1})
  const root = planner.root
  const branches = root.entries[0].result.branches.filter(branch => branch.state)
  assert(branches.length > 0)
  const original = root.state.ball[0]
  const secondOriginal = branches[1]?.state.ball[0]
  if (branches[1]) assert.notStrictEqual(branches[0].state, branches[1].state)
  branches[0].state.ball[0] += 1
  assert.equal(root.state.ball[0], original)
  if (branches[1]) assert.equal(branches[1].state.ball[0], secondOriginal)
  const shifted = {...root.state, tick: root.state.tick + 1}
  assert.notEqual(stateKey(root.state), stateKey(shifted))
})

test('time budget and model configuration invalidate stale search state', () => {
  const planner = createIncrementalPlanner({maxDepth: 2, coarseCandidates: 8})
  const empty = planner.plan(frames[1], {maxExpansions: 10, maxMs: 0})
  assert.equal(empty.budget.used, 0)
  const first = planner.plan(frames[1], {maxExpansions: 1})
  assert(first.budget.used > 0)
  const changed = planner.plan(frames[1], {maxExpansions: 1, halfLife: 200})
  assert.equal(changed.reusedRoot, false)
  assert.equal(changed.budget.totalExpansions, 1)
})
