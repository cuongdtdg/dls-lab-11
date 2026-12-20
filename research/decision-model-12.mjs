// Pure research model for the next decision architecture.
// It is deliberately not imported by Lab 1.1 and performs no I/O.

export const ACTION_FAMILIES = Object.freeze([
  'carry', 'groundPass', 'loftPass', 'cross', 'shot',
  'press', 'cover', 'support', 'intercept', 'oneTouch'
])

const finite = (x, fallback = 0) => Number.isFinite(x) ? x : fallback
const copy = value => value == null ? value : JSON.parse(JSON.stringify(value))

export function interval(lower, upper = lower, reason = 'unknown') {
  const lo = finite(Math.min(lower, upper))
  const hi = finite(Math.max(lower, upper))
  return {lower: lo, upper: hi, width: hi - lo, reason}
}

export function robustUtility(range, riskAversion = 0.35) {
  const r = interval(range?.lower ?? 0, range?.upper ?? 0, range?.reason)
  const risk = Math.max(0, Math.min(1, finite(riskAversion, 0.35)))
  return r.lower - risk * r.width
}

function observationQuality(frame) {
  const diag = frame?.diag ?? frame?.quality ?? {}
  const age = finite(diag.age ?? frame?.age, 0)
  const residual = finite(diag.residual ?? frame?.residual, 0)
  const usable = frame?.usable !== false && frame?.ready !== false
  return {usable, age, residual, epoch: diag.epoch ?? frame?.epoch ?? 0}
}

// The result is a belief container. Unknown engine state remains unknown.
export function beliefFromFrame(frame, previous = null) {
  const q = observationQuality(frame)
  const selected = frame?.selected ?? frame?.id ?? null
  const owners = Array.isArray(frame?.owners) ? [...frame.owners] : []
  const phase = frame?.phase ?? frame?.frame?.phase ?? null
  const tick = frame?.tick ?? frame?.frame?.tick ?? null
  const sameEpoch = previous && previous.engine.epoch === q.epoch
  return {
    physical: {
      players: copy(frame?.players ?? frame?.frame?.players ?? []),
      ball: copy(frame?.ball ?? frame?.frame?.ball ?? null),
      ground: copy(frame?.ground ?? frame?.frame?.ground ?? null)
    },
    engine: {
      tick, phase, selected, owners,
      att: frame?.att ?? frame?.frame?.att ?? null,
      queues: copy(frame?.queues ?? null),
      schedules: copy(frame?.schedules ?? null),
      animation: copy(frame?.animation ?? null),
      epoch: q.epoch,
      continuous: Boolean(sameEpoch && q.usable)
    },
    tactical: {
      possession: owners.length === 1 ? 'owned' : owners.length > 1 ? 'contested' : 'free',
      mode: frame?.stage ?? 'unknown',
      roles: copy(frame?.roles ?? null),
      threats: copy(frame?.threats ?? []),
      controlMap: copy(frame?.controlMap ?? null)
    },
    uncertainty: {
      quality: q.usable ? 'usable' : 'degraded',
      age: q.age,
      residual: q.residual,
      missing: copy(frame?.missing ?? []),
      flags: [...(q.usable ? [] : ['unusable']), ...(sameEpoch ? [] : ['epoch-change'])]
    },
    history: {
      previousTick: previous?.engine.tick ?? null,
      lastAction: copy(previous?.history?.lastAction ?? null),
      transitions: copy(previous?.history?.transitions ?? [])
    }
  }
}

export function makeAction(spec = {}) {
  if (!ACTION_FAMILIES.includes(spec.family)) throw new RangeError('unknown action family')
  return {
    family: spec.family,
    actor: spec.actor ?? null,
    target: copy(spec.target ?? null),
    parameters: copy(spec.parameters ?? {}),
    preconditions: spec.preconditions ?? (() => true),
    transition: spec.transition ?? (() => []),
    commitment: {
      start: finite(spec.commitment?.start, 0),
      cancelDeadline: finite(spec.commitment?.cancelDeadline, 0),
      releaseDeadline: finite(spec.commitment?.releaseDeadline, Infinity)
    },
    interruptibility: spec.interruptibility ?? 'interruptible',
    fallbackActions: copy(spec.fallbackActions ?? []),
    evidenceRequired: copy(spec.evidenceRequired ?? [])
  }
}

function vectorDominates(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
  let strict = false
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) return false
    if (a[i] > b[i]) strict = true
  }
  return strict
}

export function paretoFrontier(nodes) {
  return nodes.filter((node, i) => !nodes.some((other, j) =>
    i !== j && vectorDominates(other.vector, node.vector)))
}

function defaultEvaluation(state) {
  return {interval: interval(0, 0, 'no-evaluator'), vector: [0], terminal: false}
}

function asScenarios(result) {
  if (Array.isArray(result)) return result
  if (result && Array.isArray(result.scenarios)) return result.scenarios
  return result ? [result] : []
}

// Bounded best-first / beam search over typed action-state pairs.
// transition() owns the DLS-specific forward model and may return interval states.
export function searchChains(root, config = {}) {
  const horizon = Math.max(1, Math.floor(config.horizon ?? 6))
  const beamWidth = Math.max(1, Math.floor(config.beamWidth ?? 12))
  const branchLimit = Math.max(1, Math.floor(config.branchLimit ?? 4))
  const riskAversion = finite(config.riskAversion, 0.35)
  const actionsFor = config.actions ?? (() => [])
  const transition = config.transition ?? (() => [])
  const evaluate = config.evaluate ?? defaultEvaluation
  let frontier = [{state: root, chain: [], vector: [0], interval: interval(0, 0), score: 0, terminal: false}]
  const all = []

  for (let depth = 0; depth < horizon && frontier.length; depth++) {
    const expanded = []
    for (const node of frontier) {
      if (node.terminal) { expanded.push(node); continue }
      const actions = actionsFor(node.state, node) || []
      for (const action of actions.slice(0, branchLimit)) {
        if (action.preconditions && !action.preconditions(node.state, node)) continue
        const responses = asScenarios(transition(node.state, action, node)).slice(0, branchLimit)
        for (const response of responses) {
          const state = response.state ?? response.nextState ?? response
          const result = evaluate(state, {node, action, response}) || defaultEvaluation(state)
          const actionRange = result.interval ?? interval(result.value ?? 0)
          const child = {
            state,
            chain: [...node.chain, {action, response: copy(response)}],
            vector: Array.isArray(result.vector) ? result.vector : [robustUtility(actionRange, riskAversion)],
            interval: actionRange,
            score: robustUtility(actionRange, riskAversion),
            terminal: Boolean(result.terminal),
            invalidation: result.invalidation ?? null
          }
          expanded.push(child)
        }
      }
    }
    const frontierOnly = paretoFrontier(expanded)
    frontier = frontierOnly
      .sort((a, b) => b.score - a.score || b.chain.length - a.chain.length)
      .slice(0, beamWidth)
    all.push(...frontier)
    if (frontier.every(node => node.terminal)) break
  }
  const candidates = paretoFrontier(all.length ? all : frontier)
    .sort((a, b) => b.score - a.score || a.chain.length - b.chain.length)
  return {best: candidates[0] ?? null, frontier: candidates, explored: all.length}
}

export function shouldReplan(previous, current, goal = null) {
  if (!previous || !current) return {replan: true, reason: 'missing-state'}
  const a = previous.engine, b = current.engine
  if (a.epoch !== b.epoch) return {replan: true, reason: 'epoch'}
  if (a.selected !== b.selected) return {replan: true, reason: 'selection'}
  if (a.owners.join(',') !== b.owners.join(',')) return {replan: true, reason: 'possession'}
  if (current.uncertainty.flags.includes('unusable')) return {replan: true, reason: 'quality'}
  if (goal?.cancelDeadline != null && b.tick >= goal.cancelDeadline)
    return {replan: true, reason: 'cancel-deadline'}
  return {replan: false, reason: 'within-commitment'}
}

export function skillGoal(plan, nowTick = 0) {
  const first = plan?.chain?.[0]
  if (!first) return null
  const action = first.action
  return {
    objective: action.family,
    actor: action.actor,
    target: copy(action.target),
    parameters: copy(action.parameters),
    latestStart: nowTick + action.commitment.start,
    cancelDeadline: nowTick + action.commitment.cancelDeadline,
    releaseDeadline: nowTick + action.commitment.releaseDeadline,
    acceptableModes: copy(action.fallbackActions),
    evidenceRequired: copy(action.evidenceRequired),
    chainId: plan.chain.map(x => x.action.family).join('>')
  }
}

// Small-team assignment with an explicit unassigned option. The cost function
// should include ETA, threat, and exposed-space cost, not only distance.
export function assignThreats(defenders, threats, cost, unassignedCost = 1e6) {
  const ds = defenders ?? [], ts = threats ?? []
  const memo = new Map()
  function solve(i, used) {
    const key = `${i}/${used}`
    if (memo.has(key)) return memo.get(key)
    if (i >= ds.length) return {cost: 0, pairs: []}
    let best = {cost: unassignedCost, pairs: [{defender: ds[i], threat: null}]}
    const skip = solve(i + 1, used)
    if (unassignedCost + skip.cost < best.cost)
      best = {cost: unassignedCost + skip.cost, pairs: [{defender: ds[i], threat: null}, ...skip.pairs]}
    for (let j = 0; j < ts.length; j++) {
      if (used & (1 << j)) continue
      const rest = solve(i + 1, used | (1 << j))
      const candidate = {cost: finite(cost(ds[i], ts[j])), pairs: [{defender: ds[i], threat: ts[j]}, ...rest.pairs]}
      candidate.cost += rest.cost
      if (candidate.cost < best.cost) best = candidate
    }
    memo.set(key, best)
    return best
  }
  return solve(0, 0)
}

export function responseEnvelope(scenarios = []) {
  const arrivals = scenarios.map(s => s.arrival).filter(Number.isFinite)
  const lower = arrivals.length ? Math.min(...arrivals) : Infinity
  const upper = arrivals.length ? Math.max(...arrivals) : Infinity
  return {
    count: scenarios.length,
    arrival: interval(lower, upper, 'response-scenarios'),
    possession: [...new Set(scenarios.map(s => s.possession).filter(Boolean))],
    exposedSpace: scenarios.map(s => s.exposedSpace).filter(Boolean),
    labels: scenarios.map(s => s.label).filter(Boolean)
  }
}

