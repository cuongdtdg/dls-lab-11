import {load, read, save, stats} from './data.mjs'
import {adjacent} from '../../engine/index.mjs'
import {decide} from '../../src/planner.mjs'
import {adaptivePlan, actionKey} from '../../src/hierarchical-planner-15.mjs'
import {createIncrementalPlanner} from '../../src/incremental-planner-16.mjs'
import {model} from './revisions.mjs'

const corpus = load('corpus').selected
const historical = await model('fe85008')

function familyOf(action) {
  return action?.family ?? action?.kind ?? null
}

function labKey(result) {
  const action = result?.best
  return action ? [action.kind, action.key ?? null, action.receiver ?? null,
    action.n ?? null, action.deg ?? null] : null
}

function plannerKey(action) {
  return action ? actionKey(action) : null
}

function sequence(seed, length = 6) {
  const rows = [seed]
  let previous = read(seed)
  for (let offset = 1; offset < length; offset++) {
    const row = {...seed, i: seed.i + offset}
    const frame = read(row)
    if (!adjacent(previous, frame) || frame.phase !== previous.phase || frame.count !== previous.count) break
    rows.push(row)
    previous = frame
  }
  return rows.length === length ? rows : null
}

function chooseSeeds() {
  const seeds = []
  const seen = new Set()
  for (const role of ['ours', 'opponent', 'free']) {
    for (const pool of ['contact', 'lab1', 'lab11']) {
      const rows = corpus.filter(row => row.role === role && row.pool === pool)
      for (let i = 0; i < rows.length && seeds.length < 18; i += Math.max(1, Math.floor(rows.length / 3))) {
        const item = sequence(rows[i])
        if (!item) continue
        const key = `${rows[i].pool}/${rows[i].file}/${rows[i].i}`
        if (seen.has(key)) continue
        seen.add(key)
        seeds.push(item)
      }
    }
  }
  return seeds.slice(0, 18)
}

function summarize(xs) {
  return xs.length ? stats(xs.map(Number)) : {n: 0}
}

function validInterval(value) {
  return !!value && Number.isFinite(value.lower) && Number.isFinite(value.upper) && value.lower <= value.upper
}

function runSequence(rows) {
  const planner = createIncrementalPlanner({maxDepth: 2, coarseCandidates: 8, rootBreadth: 3})
  const records = []
  let previous = null
  for (const row of rows) {
    const frame = read(row)
    const startLab = performance.now()
    const lab = decide(frame, {all: true, deep: false})
    const labMs = performance.now() - startLab

    const startForward = performance.now()
    const forward = historical.planFrame(frame, {maxDepth: 1, maxCandidates: 6, maxTransitions: 32})
    const forwardMs = performance.now() - startForward

    const startHierarchical = performance.now()
    const hierarchical = adaptivePlan(frame, {
      mode: 'adaptive', coarseCandidates: 10, refineCandidates: 4,
      deepDepth: 2, deepTransitions: 32
    })
    const hierarchicalMs = performance.now() - startHierarchical

    const startIncremental = performance.now()
    const incremental = planner.plan(frame, {maxExpansions: 4, maxMs: 75})
    const incrementalMs = performance.now() - startIncremental

    const root = incremental.root
    const rootInvariant = root && root.bestEntry && validInterval(root.bestValue) &&
      JSON.stringify(root.bestValue) === JSON.stringify(root.bestEntry.value)
    const record = {
      row,
      tick: frame.tick,
      lab: {ms: labMs, action: labKey(lab), family: familyOf(lab.best)},
      forward: {ms: forwardMs, action: plannerKey(forward.policy?.action),
        family: familyOf(forward.policy?.action), stage: forward.stage},
      hierarchical: {ms: hierarchicalMs, action: plannerKey(hierarchical.action),
        family: familyOf(hierarchical.action), tier: hierarchical.tier},
      incremental: {ms: incrementalMs, action: plannerKey(incremental.action),
        family: familyOf(incremental.action), tier: incremental.tier,
        reusedRoot: incremental.reusedRoot, used: incremental.budget.used,
        open: incremental.budget.open, interval: incremental.value,
        rootInvariant: !!rootInvariant, rootEntries: root?.entries.length ?? 0,
        cache: planner.cacheSize}
    }
    record.stability = previous ? {
      labSame: JSON.stringify(previous.lab.action) === JSON.stringify(record.lab.action),
      forwardSame: previous.forward.action === record.forward.action,
      hierarchicalSame: previous.hierarchical.action === record.hierarchical.action,
      incrementalSame: previous.incremental.action === record.incremental.action
    } : null
    records.push(record)
    previous = record
  }
  return records
}

function anytimeProbe(rows) {
  const out = []
  for (const row of rows.slice(0, 9)) {
    const frame = read(row)
    const planner = createIncrementalPlanner({maxDepth: 3, coarseCandidates: 8, rootBreadth: 3})
    const slices = []
    for (const budget of [1, 2, 4, 8]) {
      const result = planner.plan(frame, {maxExpansions: budget})
      slices.push({budget, action: plannerKey(result.action), family: familyOf(result.action),
        lower: result.value?.lower, upper: result.value?.upper,
        width: result.value ? result.value.upper - result.value.lower : null,
        rootEntries: result.root?.entries.length ?? 0,
        totalExpansions: result.budget.totalExpansions,
        open: result.budget.open})
    }
    out.push({row, slices})
  }
  return out
}

const sequences = chooseSeeds()
const records = sequences.flatMap(runSequence)
const anytime = anytimeProbe(sequences.flatMap(rows => rows.slice(0, 1)))
const flat = records.map(record => record.incremental)
const report = {
  baseline: {
    lab11: 'src/planner.mjs decide(all=true,deep=false)',
    forward: 'fe85008 planFrame(maxDepth=1,maxCandidates=6,maxTransitions=32)',
    hierarchical: 'hierarchical-planner-15 source unchanged since b87db3a, evaluated with current decision-core-14 (adaptive, coarse=10, refine=4, deepDepth=2, deepTransitions=32)',
    incremental: 'acb7adb createIncrementalPlanner(maxDepth=2,coarse=8,rootBreadth=3,maxExpansions=4,maxMs=75)'
  },
  sequences: {count: sequences.length, length: sequences[0]?.length ?? 0},
  records,
  aggregate: {
    records: records.length,
    rootReused: flat.filter(record => record.reusedRoot).length,
    rootRebuilt: flat.filter(record => !record.reusedRoot).length,
    rootInvariantFailures: flat.filter(record => !record.rootInvariant).length,
    available: flat.filter(record => record.action).length,
    incrementalLatency: summarize(flat.map(record => record.ms)),
    labLatency: summarize(records.map(record => record.lab.ms)),
    forwardLatency: summarize(records.map(record => record.forward.ms)),
    hierarchicalLatency: summarize(records.map(record => record.hierarchical.ms)),
    meanExpansions: flat.reduce((sum, record) => sum + record.used, 0) / Math.max(1, flat.length),
    meanOpen: flat.reduce((sum, record) => sum + record.open, 0) / Math.max(1, flat.length),
    actionFamilyCounts: Object.fromEntries([...new Set(flat.map(record => record.family))].map(family =>
      [family ?? 'none', flat.filter(record => record.family === family).length]))
  },
  anytime,
  interpretation: {
    observedReplayActionIsNotOptimalityLabel: true,
    counterfactualOutcomesScored: false,
    liveGameUsed: false
  }
}
save('incremental-validation', report)
console.log(JSON.stringify({sequences: report.sequences, aggregate: report.aggregate,
  anytime: report.anytime.map(item => item.slices)}, null, 2))

