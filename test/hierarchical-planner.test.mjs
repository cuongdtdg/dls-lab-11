import test from 'node:test'
import assert from 'node:assert/strict'
import {load, read} from '../research/validation/data.mjs'
import {
  adaptivePlan,
  createAdaptivePlanner,
  screenActions,
  actionKey
} from '../src/hierarchical-planner-15.mjs'
import {createDecisionContext, generateActions} from '../src/decision-core-14.mjs'

const rows = load('corpus').selected.slice(0, 3)
const frames = rows.map(read)

test('hierarchical screen is deterministic and retains family coverage', () => {
  for (const frame of frames) {
    const context = createDecisionContext(frame)
    assert(context)
    const actions = generateActions(context.state)
    const a = screenActions(actions, {maxCandidates: 8})
    const b = screenActions(actions, {maxCandidates: 8})
    assert.deepEqual(a.candidates.map(actionKey), b.candidates.map(actionKey))
    assert(a.considered >= a.retained)
    assert(a.familyCoverage >= 1)
    assert(a.candidates.length <= 8)
  }
})

test('refined tier produces finite outputs without invoking deep search', () => {
  for (const frame of frames) {
    const result = adaptivePlan(frame, {
      mode: 'refined',
      coarseCandidates: 8,
      refineCandidates: 3,
      deepOnUrgent: false
    })
    assert(['planned', 'observe'].includes(result.stage))
    assert.equal(result.tier, 'refined')
    assert(result.coverage.refined <= 3)
    for (const row of result.refined) {
      if (row.result.oneStep) {
        assert(Number.isFinite(row.result.oneStep.lower))
        assert(Number.isFinite(row.result.oneStep.upper))
        assert(row.result.oneStep.lower <= row.result.oneStep.upper)
      }
    }
  }
})

test('stateful planner reuses only an identical observable state', () => {
  const planner = createAdaptivePlanner({
    mode: 'coarse',
    coarseCandidates: 5
  })
  const first = planner.plan(frames[0])
  const same = planner.plan(frames[0])
  assert.equal(first.reused, false)
  assert.equal(same.reused, true)
  const changed = {...frames[0], tick: frames[0].tick + 1}
  const next = planner.plan(changed)
  assert.equal(next.reused, false)
})

