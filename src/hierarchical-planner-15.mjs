// Multi-fidelity tactical planner for build 167.
//
// The module keeps decision-core-14 as the authoritative transition model.
// It adds a deterministic screening tier, a selective detailed tier, and an
// optional deep search tier. The tiers are deliberately explicit so callers
// can budget computation without changing the game-facing control layer.
import {
  createDecisionContext,
  generateActions,
  forwardAction,
  planFrame,
  observationIssue
} from './decision-core-14.mjs'

const families = Object.freeze([
  'shot', 'groundPass', 'loftPass', 'carry', 'intercept', 'press', 'cover',
  'wait', 'queued'
])

const finite = value => Number.isFinite(value) ? value : 0
const rounded = (value, scale = 1000) => Number.isFinite(value) ? Math.round(value * scale) : 0

function actionKey(action) {
  return JSON.stringify([
    action?.actor ?? null,
    action?.family ?? null,
    action?.key ?? null,
    action?.n ?? null,
    rounded(action?.deg),
    action?.receiver ?? null,
    action?.marker ?? null,
    !!action?.support,
    action?.arrive ?? null,
    action?.duration ?? null,
    action?.reason ?? null,
    action?.target?.map(value => rounded(value, 32768)) ?? null
  ])
}

function proposalFeatures(action) {
  const proposal = action?.proposal
  const target = action?.target
  const progress = target ? Math.hypot(target[0], target[1]) : 0
  const feasible = proposal ? Number(proposal.inPlay && !proposal.offside) : 1
  const open = proposal ? Number(proposal.open) : action?.family === 'shot' ? 1 : 0
  const value = proposal ? finite(proposal.value) : action?.family === 'shot' ? 1 : 0
  const edge = proposal ? finite(proposal.edge) : 0
  const risk = proposal ? Number(!!proposal.risk) + Number(!!proposal.pressureAt) : 0
  const duration = finite(action?.duration ?? action?.time ?? proposal?.time)
  return { feasible, open, value, edge, risk, progress, duration }
}

function lexicographicScore(action) {
  const f = proposalFeatures(action)
  // The cheap tier is an admissible ordering aid, not a tactical value. It
  // never claims to prove that a discarded action cannot win.
  return [f.feasible, f.open, f.value, f.edge, f.progress, -f.risk, -f.duration]
}

function compareLex(left, right) {
  const a = lexicographicScore(left)
  const b = lexicographicScore(right)
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return b[i] - a[i]
  }
  return actionKey(left).localeCompare(actionKey(right))
}

function dominates(left, right) {
  const a = lexicographicScore(left)
  const b = lexicographicScore(right)
  let strict = false
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) return false
    if (a[i] > b[i]) strict = true
  }
  return strict
}

function unique(actions) {
  const seen = new Set()
  const result = []
  for (const action of actions) {
    const key = actionKey(action)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(action)
  }
  return result
}

/**
 * Cheap action reduction. One representative is retained for each tactical
 * family, then the non-dominated set is retained. The result is intentionally
 * a candidate set, never a proof of optimality.
 */
export function screenActions(actions, { maxCandidates = 10 } = {}) {
  const all = unique(actions)
  const representatives = []
  for (const family of families) {
    const group = all.filter(action => action.family === family)
    if (group.length) representatives.push(group.slice().sort(compareLex)[0])
  }
  const front = all.filter(action => !all.some(other => other !== action && dominates(other, action)))
  const ranked = unique([...representatives, ...front]).sort(compareLex)
  const limit = Math.max(1, Math.floor(maxCandidates))
  return {
    candidates: ranked.slice(0, limit),
    considered: all.length,
    retained: ranked.length,
    discarded: Math.max(0, all.length - ranked.length),
    familyCoverage: new Set(representatives.map(action => action.family)).size
  }
}

function interval(result) {
  const value = result?.oneStep
  if (!value || !Number.isFinite(value.lower) || !Number.isFinite(value.upper)) return null
  return value
}

function detailedScore(row) {
  const value = interval(row.result)
  if (!value) return [-Infinity, -Infinity, -Infinity, -Infinity]
  const spread = Math.max(0, value.upper - value.lower)
  const unresolved = (row.result.branches ?? []).filter(branch => branch.state?.blocked || branch.state?.event).length
  return [value.lower, -spread, -unresolved, value.upper]
}

function compareDetailed(left, right) {
  const a = detailedScore(left)
  const b = detailedScore(right)
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return b[i] - a[i]
  }
  return left.index - right.index
}

function isImmediate(frame, context) {
  const state = context.state
  const selected = state.players[state.selected]
  const queued = Object.values(state.queues).some(queue => queue.held || queue.left)
  const opponent = state.possession === 'opponent'
  const free = state.owner == null
  const lock = !!selected?.lock
  return {
    queued,
    opponent,
    free,
    lock,
    urgent: queued || lock || free || opponent,
    tick: frame.tick
  }
}

function frameKey(frame) {
  const selected = frame.players?.[frame.selected]
  return JSON.stringify([
    frame.tick, frame.phase, frame.selected, frame.who, frame.mask, frame.touch,
    frame.power, frame.angle, frame.mag, frame.ball?.slice(0, 10),
    selected?.x, selected?.y, selected?.vx, selected?.vy, selected?.anim,
    selected?.task, selected?.mode
  ])
}

function normalizeConfig(config) {
  return {
    coarseCandidates: 10,
    refineCandidates: 4,
    deepCandidates: 4,
    deepDepth: 2,
    deepTransitions: 64,
    refineMargin: 0.05,
    deepOnUrgent: true,
    ...config
  }
}

/**
 * Run an anytime decision with progressively more expensive models.
 * `mode: coarse` returns after screening, `mode: refined` runs selected
 * one-step transitions, and `mode: deep` forces the incumbent tree search.
 */
export function adaptivePlan(frame, config = {}) {
  const cfg = normalizeConfig(config)
  const context = createDecisionContext(frame, cfg)
  if (!context) return { stage: 'unavailable', tier: 'none', reason: observationIssue(frame) }
  if (!context.state.controlReady) {
    return { stage: 'observe', tier: 'state', reason: context.state.blocked, root: context.state }
  }

  const actions = generateActions(context.state)
  const screened = screenActions(actions, { maxCandidates: cfg.coarseCandidates })
  const urgency = isImmediate(frame, context)
  if (cfg.mode === 'coarse') {
    return {
      stage: screened.candidates.length ? 'coarse' : 'observe',
      tier: 'screen', action: screened.candidates[0] ?? null,
      root: context.state, urgency, coverage: screened
    }
  }

  const refineCount = Math.max(1, Math.floor(cfg.refineCandidates))
  const refined = screened.candidates.slice(0, refineCount).map((action, index) => ({
    index,
    action,
    result: forwardAction(frame, action, cfg)
  }))
  const ranked = refined.slice().sort(compareDetailed)
  const best = ranked.find(row => interval(row.result))
  const second = ranked.find(row => row !== best && interval(row.result))
  const margin = best && second
    ? interval(best.result).lower - interval(second.result).lower
    : Infinity
  const close = Number.isFinite(margin) && margin <= cfg.refineMargin
  // A close interval between two commands in the same family is usually a
  // parameter choice that the next observation can resolve. Deep search is
  // reserved for a possible tactical-family switch, where extra model detail
  // can actually change the action class.
  const familySwitch = !!best && !!second && best.action.family !== second.action.family
  const deep = cfg.mode === 'deep' || (
    cfg.mode !== 'refined' && close && familySwitch &&
    (!cfg.deepOnUrgent || urgency.urgent)
  )

  let deepResult = null
  if (deep) {
    deepResult = planFrame(frame, {
      ...cfg,
      maxDepth: cfg.deepDepth,
      maxCandidates: cfg.deepCandidates,
      maxTransitions: cfg.deepTransitions
    })
  }
  const selected = deepResult?.policy?.action ?? best?.action ?? screened.candidates[0] ?? null
  return {
    stage: selected ? 'planned' : 'observe',
    tier: deepResult ? 'deep' : 'refined',
    action: selected,
    root: context.state,
    urgency,
    coverage: {
      ...screened,
      refined: refined.length,
      detailed: ranked.filter(row => interval(row.result)).length,
      close,
      familySwitch,
      margin
    },
    refined,
    deep: deepResult
  }
}

/**
 * Stateful wrapper for a real-time caller. It reuses the last result only
 * when the observable decision state is identical. A changed frame always
 * goes through the screening tier again, while a caller may explicitly force
 * a deep pass with `plan(frame, {mode: 'deep'})`.
 */
export function createAdaptivePlanner(config = {}) {
  let previousKey = null
  let previousResult = null
  return {
    plan(frame, extra = {}) {
      const key = frameKey(frame)
      if (key === previousKey && previousResult && extra.reuse !== false) {
        return { ...previousResult, reused: true }
      }
      const result = adaptivePlan(frame, { ...config, ...extra })
      previousKey = key
      previousResult = result
      return { ...result, reused: false }
    },
    reset() {
      previousKey = null
      previousResult = null
    },
    get last() {
      return previousResult
    }
  }
}

export { actionKey, proposalFeatures }
