// Set-valued, event-based research planner.
// This module is independent from Lab 1.1 and has no runtime side effects.

export const OWNERS = Object.freeze(['control', 'engine', 'teammate', 'opponent', 'observed', 'latent', 'derived'])
const finite = (x, fallback = 0) => Number.isFinite(x) ? x : fallback
const clone = x => x == null ? x : JSON.parse(JSON.stringify(x))

export function partitionState(state, schema = {}) {
  const result = {}
  for (const [field, owner] of Object.entries(schema)) {
    if (!OWNERS.includes(owner)) throw new RangeError(`unknown owner ${owner}`)
    result[field] = {owner, value: clone(state?.[field])}
  }
  return result
}

export function timeDiscount(duration, rho = 0) {
  const t = Math.max(0, finite(duration))
  return Math.exp(-Math.max(0, finite(rho)) * t)
}

export function discountVector(vector, duration, rho = 0, hardPrefix = 4) {
  const d = timeDiscount(duration, rho)
  return (vector ?? []).map((x, i) => i < hardPrefix ? finite(x) : finite(x) * d)
}

export function componentMin(vectors) {
  if (!vectors.length) return []
  const n = Math.min(...vectors.map(v => v.length))
  return Array.from({length: n}, (_, i) => Math.min(...vectors.map(v => finite(v[i]))))
}

export function componentMax(vectors) {
  if (!vectors.length) return []
  const n = Math.min(...vectors.map(v => v.length))
  return Array.from({length: n}, (_, i) => Math.max(...vectors.map(v => finite(v[i]))))
}

export function lexCompare(a, b) {
  const n = Math.min(a?.length ?? 0, b?.length ?? 0)
  for (let i = 0; i < n; i++) {
    if (a[i] > b[i]) return 1
    if (a[i] < b[i]) return -1
  }
  return (a?.length ?? 0) - (b?.length ?? 0)
}

export function lowerPareto(nodes) {
  return nodes.filter((node, i) => !nodes.some((other, j) =>
    i !== j && lexCompare(other.lower, node.lower) >= 0 &&
    other.lower.some((x, k) => x > node.lower[k])))
}

function terminalValue(evaluate, belief, meta) {
  const value = evaluate?.(belief, meta)
  if (Array.isArray(value)) return {lower: value, upper: value}
  return {
    lower: value?.lower ?? [0],
    upper: value?.upper ?? value?.lower ?? [0]
  }
}

function combine(immediate, future, combineValue, context) {
  if (!combineValue) throw new Error('explicit SMDP value composition required')
  return combineValue(immediate, future, context)
}

// Event-based AND-OR search. OR nodes belong to the tool. Every response in
// an action's response set is an AND branch and must remain in the policy.
export function planAndOr(root, config = {}) {
  const maxEvents = Math.max(1, Math.floor(config.maxEvents ?? 6))
  const horizonTicks = Math.max(1, finite(config.horizonTicks, 390))
  const maxActions = Math.max(1, Math.floor(config.maxActions ?? 8))
  const maxResponses = Math.max(1, Math.floor(config.maxResponses ?? 6))
  const enumerate = config.enumerate ?? (() => [])
  const responses = config.responses ?? (() => [])
  const evaluate = config.evaluate ?? (() => [0])
  const combineValue = config.combineValue
  const keyOf = config.keyOf ?? ((belief, depth, time) => `${depth}/${time}/${JSON.stringify(belief)}`)
  const memo = new Map()

  function solve(belief, depth, time) {
    const key = keyOf(belief, depth, time)
    if (memo.has(key)) return memo.get(key)
    if (depth >= maxEvents || time >= horizonTicks) {
      const terminal = terminalValue(evaluate, belief, {terminal: true, depth, time})
      const out = {lower: terminal.lower, upper: terminal.upper, action: null, branches: [], depth, time, terminal: true}
      memo.set(key, out)
      return out
    }

    const candidates = []
    for (const action of (enumerate(belief) ?? []).slice(0, maxActions)) {
      if (action.precondition && !action.precondition(belief)) continue
      const rs = (responses(belief, action) ?? []).slice(0, maxResponses)
      if (!rs.length) continue
      const branches = []
      for (const response of rs) {
        const duration = Math.max(1, Math.floor(finite(response.duration ?? action.duration, 1)))
        const nextTime = time + duration
        if (nextTime > horizonTicks) continue
        const nextBelief = response.nextBelief ?? response.belief ?? response.state
        if (nextBelief == null) continue
        const immediate = terminalValue(evaluate, nextBelief, {
          terminal: false, depth: depth + 1, time: nextTime,
          action, response, duration
        })
        const continuation = solve(nextBelief, depth + 1, nextTime)
        const value = combine(immediate, continuation, combineValue, {action, response, duration, depth, time:nextTime})
        branches.push({response: clone(response), duration, nextBelief, ...value, continuation})
      }
      if (!branches.length) continue
      const lower = componentMin(branches.map(b => b.lower))
      const upper = componentMax(branches.map(b => b.upper))
      candidates.push({action: clone(action), branches, lower, upper, depth, time})
    }

    const ordered = lowerPareto(candidates).sort((a, b) => lexCompare(b.lower, a.lower))
    const best = ordered[0] ?? {
      lower: terminalValue(evaluate, belief, {terminal: true, depth, time}).lower,
      upper: terminalValue(evaluate, belief, {terminal: true, depth, time}).upper,
      action: null, branches: [], depth, time, terminal: true
    }
    memo.set(key, best)
    return best
  }

  const policy = solve(root, 0, 0)
  return {policy, explored: memo.size}
}

export function actionOutcomeBounds(branches) {
  return {
    guaranteed: componentMin(branches.map(b => b.lower)),
    possible: componentMax(branches.map(b => b.upper)),
    labels: branches.map(b => b.response?.label).filter(Boolean),
    count: branches.length
  }
}

export function checkInvariants(node) {
  const errors = []
  if (!Number.isFinite(node?.time) || node.time < 0) errors.push('time')
  for (const branch of node?.branches ?? []) {
    if (!Number.isFinite(branch.duration) || branch.duration < 1) errors.push('duration')
    if (branch.continuation && branch.continuation.time < node.time + branch.duration)
      errors.push('time-not-monotone')
    if (branch.response?.selectedOutcome === true && branch.response?.owner === 'opponent')
      errors.push('uncontrolled-outcome-as-decision')
  }
  return {ok:errors.length === 0, errors}
}

export function classifyResponse(response, knowledge = {}) {
  const forced = knowledge.forced?.has?.(response.label) || response.forced === true
  const supported = knowledge.supported?.has?.(response.label) || response.supported === true
  return forced ? 'forced' : supported ? 'supported' : 'speculative'
}

export function guaranteedSpaceDelta(before, after, responseSet) {
  const deltas = (responseSet ?? []).map(response =>
    response.spaceDelta ?? (after(response.nextBelief) - before))
  return {
    guaranteed: deltas.length ? Math.min(...deltas) : -Infinity,
    possible: deltas.length ? Math.max(...deltas) : -Infinity,
    deltas
  }
}

export function eventPlanGoal(policy, nowTick = 0) {
  const action = policy?.action
  if (!action) return null
  const commitment = action.commitment ?? {}
  return {
    action: clone(action),
    start: nowTick + finite(commitment.start),
    cancelDeadline: nowTick + finite(commitment.cancelDeadline),
    releaseDeadline: nowTick + finite(commitment.releaseDeadline, Infinity),
    branchCount: policy.branches?.length ?? 0,
    guaranteed: policy.lower,
    possible: policy.upper
  }
}


// DLS-specific bounds for arrival intervals. The margin is not a probability.
export function controlMarginBounds(own, opponent, contactGap = 0) {
  const ownMin = finite(own?.earliest, Infinity)
  const ownMax = finite(own?.latest, Infinity)
  const oppMin = finite(opponent?.earliest, Infinity)
  const oppMax = finite(opponent?.latest, Infinity)
  const lower = oppMin - ownMax - Math.max(0, finite(contactGap))
  const upper = oppMax - ownMin - Math.max(0, finite(contactGap))
  const classification = lower > 0 ? 'guaranteed-own' : upper < 0 ? 'guaranteed-opponent' : 'contested'
  return {lower, upper, classification}
}

// Risk policy is supplied by the match-context layer. This helper deliberately
// contains no fixed tactical weights or engine thresholds.
export function selectWithRiskBudget(candidates, policy = {}) {
  const feasible = policy.feasible ?? (() => true)
  const fallback = policy.fallback ?? (() => false)
  const compare = policy.compare ?? ((a, b) => lexCompare(b.lower ?? [], a.lower ?? []))
  const safe = (candidates ?? []).filter(feasible)
  const pool = safe.length ? safe : (candidates ?? []).filter(fallback)
  return [...pool].sort(compare)[0] ?? null
}

// Keep an unexpanded node while its admissible upper bound can still beat the
// incumbent lower bound. The comparison is supplied by the value model.
export function pruneByUpperBound(nodes, incumbent, canBeat) {
  if (!incumbent) return [...(nodes ?? [])]
  const test = canBeat ?? ((upper, lower) => lexCompare(upper, lower) > 0)
  return (nodes ?? []).filter(node => test(node.upper, incumbent.lower))
}

