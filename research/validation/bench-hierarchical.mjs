import {load, read, save} from './data.mjs'
import {planFrame} from '../../src/decision-core-14.mjs'
import {adaptivePlan} from '../../src/hierarchical-planner-15.mjs'

const rows = load('corpus').selected.slice(0, 36)
const configs = {
  coarse: {mode: 'coarse', coarseCandidates: 10},
  refined: {mode: 'refined', coarseCandidates: 10, refineCandidates: 4},
  adaptive: {
    mode: 'adaptive', coarseCandidates: 10, refineCandidates: 4,
    deepOnUrgent: true, deepDepth: 2, deepTransitions: 64
  },
  baseline: {maxDepth: 2, maxTransitions: 64}
}

const key = action => action ? [
  action.family ?? action.kind, action.key ?? null, action.n ?? null,
  action.deg ?? null, action.receiver ?? null, action.arrive ?? null
] : null
const summary = values => {
  const sorted = values.slice().sort((a, b) => a - b)
  const q = p => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)]
  return {
    n: values.length,
    mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    p50: q(.5), p95: q(.95), max: q(1)
  }
}

function run(name, config) {
  const times = [], actions = [], tiers = {}, coverage = []
  for (const row of rows) {
    const frame = read(row)
    const start = performance.now()
    const result = name === 'baseline' ? planFrame(frame, config) : adaptivePlan(frame, config)
    times.push(performance.now() - start)
    actions.push(key(name === 'baseline' ? result.policy?.action : result.action))
    if (name !== 'baseline') {
      tiers[result.tier] = (tiers[result.tier] ?? 0) + 1
      coverage.push(result.coverage)
    }
  }
  return {
    name,
    latency: summary(times),
    actions,
    tiers: Object.keys(tiers).length ? tiers : undefined,
    coverage: coverage.length ? {
      meanConsidered: coverage.reduce((s, x) => s + x.considered, 0) / coverage.length,
      meanRetained: coverage.reduce((s, x) => s + x.retained, 0) / coverage.length,
      meanRefined: coverage.reduce((s, x) => s + (x.refined ?? 0), 0) / coverage.length,
      deepEscalations: coverage.filter(x => x.familySwitch && x.close).length
    } : undefined
  }
}

const results = Object.entries(configs).map(([name, config]) => run(name, config))
const baseline = results.find(result => result.name === 'baseline')
for (const result of results) {
  result.actionChangesVsBaseline = result.actions.filter((action, i) =>
    JSON.stringify(action) !== JSON.stringify(baseline.actions[i])).length
}
save('bench-hierarchical', {
  generatedFrom: 'corpus.selected[0:36]',
  baseline: 'decision-core-14 planFrame maxDepth=2 maxTransitions=64',
  results
})
console.log(JSON.stringify(results.map(({name, latency, tiers, coverage, actionChangesVsBaseline}) =>
  ({name, latency, tiers, coverage, actionChangesVsBaseline})), null, 2))

