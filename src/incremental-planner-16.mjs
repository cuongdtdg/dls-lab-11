// Incremental anytime planner for the DLS decision model.
//
// Unlike hierarchical-planner-15, this module does not return to the root
// frame for every refinement. It retains private state nodes, evaluated
// transitions and a frontier. The public API is deterministic when an
// expansion budget is supplied as a count.
import {
  createDecisionContext,
  generateActions,
  evaluateStateAction,
  stateValue,
  observationIssue
} from './decision-core-14.mjs'
import {rootReadiness} from './recheck.mjs'
import {screenActions, actionKey} from './hierarchical-planner-15.mjs'

const finite = value => Number.isFinite(value) ? value : 0
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value))

// Repeated slices may share a tree only on the same measured input.
function stateKey(state) {
  return JSON.stringify([state.tick,state.time,state.phase,state.selected,state.owner,state.signs,
    state.ground,state.controlReady,state.contested,state.ball,state.queues,state.support,
    state.lines,state.observedPass,state.players,state.head.toString('base64')])
}

// A predicted event has relative time, hypothetical orders and contact
// history. Match physical observations for ordering only. Never import a
// simulated value, deadline or parent link into an observed root.
export function continuationKey(s) {
  return JSON.stringify([s.tick,s.phase,s.selected,s.owner,s.signs,s.ground,s.ball,s.queues,
    s.contested,s.players.map(p=>p.active?[p.id,p.attrs,p.x,p.y,p.vx,p.vy,p.angle,p.task,p.anim]:null)])
}

function actionOrder(action, preferredFamilies) {
  const index = preferredFamilies.indexOf(action.family)
  const proposal = action.proposal
  const feasible = proposal ? Number(proposal.inPlay && !proposal.offside) : 1
  const tactical = proposal ? finite(proposal.value) : action.family === 'shot' ? 1 : 0
  const open = proposal ? Number(proposal.open) : 0
  return [index < 0 ? preferredFamilies.length : index, -feasible, -tactical, -open]
}

function compareOrder(left, right) {
  const a = left.order, b = right.order
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return actionKey(left.action).localeCompare(actionKey(right.action))
}

function interval(value) {
  if (!value || !Number.isFinite(value.lower) || !Number.isFinite(value.upper)) return null
  return {lower: value.lower, upper: Math.max(value.lower, value.upper)}
}

function scale(value, duration, halfLife) {
  const gamma = 2 ** (-Math.max(0, finite(duration)) / Math.max(1, halfLife))
  return {lower: gamma * value.lower, upper: gamma * value.upper}
}

function combine(branches) {
  const values = branches.map(interval).filter(Boolean)
  if (!values.length) return {lower: -Infinity, upper: Infinity}
  return {
    lower: Math.min(...values.map(value => value.lower)),
    upper: Math.max(...values.map(value => value.upper))
  }
}

function rootScore(entry, riskAversion) {
  const value = interval(entry?.value)
  if (!value) return -Infinity
  const uncertainty = value.upper - value.lower
  // This is a utility selector, not a probability. A positive upside term
  // prevents the planner from treating every uncertain action as a reason to
  // hold the ball.
  return value.lower + clamp(riskAversion, 0, 1) * uncertainty
}

function nodePriority(node) {
  const value = interval(node.bestValue)
  if (!value) return -Infinity
  const width = value.upper - value.lower
  return value.upper + .25 * width - node.depth * 1e-9
}

function orderActions(state,config,preferredFamilies,limits,observed){
  const actions=generateActions(state).filter(a=>!(a.support&&limits?.supportBlock)&&
    !(a.family==='press'&&limits?.pressBlock))
  const screened=screenActions(actions,{maxCandidates:config.coarseCandidates}).candidates
  // Plain cover and a gesture have different responses. Reserve both.
  const modes=['shot','groundPass','loftPass','carry','intercept','press','cover','support','wait','queued']
  const mode=a=>a.support?'support':a.family
  const ranks=rootReadiness(observed,actions)
  const rank=a=>ranks.get(a)??0
  const ordered=[...new Set([...screened,...actions])].sort((a,b)=>rank(a)-rank(b))
  const representatives=modes.map(m=>ordered.find(a=>mode(a)===m)).filter(Boolean)
  const sorted=rows=>rows.map(action=>({action,order:[rank(action),...actionOrder(action,preferredFamilies)]})).sort(compareOrder)
  return [...sorted(representatives),...sorted(screened.filter(a=>!representatives.includes(a)))].slice(0,config.coarseCandidates)
}

function createNode(state, depth, path, config, preferredFamilies, observed) {
  const actions = depth===0 ? orderActions(state, config, preferredFamilies, config.defense, observed) : null
  const base = depth===0 ? interval(stateValue(state)) : null
  const node = {
    state,
    key: depth===0?stateKey(state):null,
    depth,
    path,
    actions,
    cursor: 0,
    entries: [],
    bestValue: base,
    bestEntry: null,
    closed: state.terminal || !state.controlReady || actions?.length===0 || depth >= config.maxDepth
  }
  // Parent links are intentionally non-enumerable so diagnostics can still
  // serialize the retained tree without creating a cycle.
  Object.defineProperty(node, 'parent', {value: null, writable: true, enumerable: false})
  return node
}

function updateNode(node, config) {
  if (!node.entries.length) return
  for (const entry of node.entries) {
    const branches = entry.result.branches.map(branch => {
      const child = branch.childNode
      if (!child || !child.expanded) return interval(branch.oneStep) ?? {lower: -Infinity, upper: Infinity}
      const future = scale(interval(child.bestValue) ?? {lower: -Infinity, upper: Infinity},
        branch.response?.duration, config.halfLife)
      const immediate = interval(branch.oneStep)
      // Preserve the already evaluated response envelope while adding the
      // deeper continuation. This prevents refinement from narrowing away an
      // interception or contact outcome that remains possible at this node.
      return immediate ? {
        lower: Math.min(immediate.lower, future.lower),
        upper: Math.max(immediate.upper, future.upper)
      } : future
    })
    entry.value = combine(branches)
  }
  const ordered = node.entries.slice().sort((a, b) =>
    rootScore(b, config.riskAversion) - rootScore(a, config.riskAversion))
  node.bestEntry = ordered[0] ?? null
  node.bestValue = node.bestEntry?.value ?? node.bestValue
  node.expanded = true
}

function updateAncestors(node, config) {
  let current = node
  while (current) {
    updateNode(current, config)
    current = current.parent
  }
}

function attachChildren(entry, node, config, preferredFamilies) {
  for (const branch of entry.result.branches) {
    if (!branch.state || node.depth + 1 > config.maxDepth) continue
    const child = createNode(branch.state, node.depth + 1,
      [...node.path, entry.action], config, preferredFamilies)
    child.bestValue = interval(branch.value)
    child.parent = node
    Object.defineProperty(branch, 'childNode', {value: child, writable: true, enumerable: false})
  }
}

function collectOpen(node, output = []) {
  if (!node.closed && (!node.actions || node.cursor < node.actions.length)) output.push(node)
  for (const entry of node.entries) {
    for (const branch of entry.result.branches) {
      if (branch.childNode) collectOpen(branch.childNode, output)
    }
  }
  return output
}

function collectNodes(node, output = []) {
  output.push(node)
  for (const entry of node.entries) {
    for (const branch of entry.result.branches) {
      if (branch.childNode) collectNodes(branch.childNode, output)
    }
  }
  return output
}

function configSignature(config) {
  return JSON.stringify([
    config.maxDepth, config.coarseCandidates, config.halfLife,
    config.assist, config.inputDelay, config.lookahead,
    config.uncertaintyTicks, config.riskBudget, config.rootBreadth,config.defense?.pressBlock,config.defense?.supportBlock
  ])
}

function bestRoot(root, riskAversion) {
  if (!root.entries.length) return null
  return root.entries.slice().sort((a, b) =>
    rootScore(b, riskAversion) - rootScore(a, riskAversion))[0]
}

export function createIncrementalPlanner(config = {}) {
  const defaults = {
    coarseCandidates: 10,
    maxDepth: 3,
    halfLife: 390,
    maxExpansions: 8,
    maxMs: Infinity,
    rootBreadth: 3,
    riskAversion: .25,
    ...config
  }
  let root = null
  let rootKey = null
  let warmFamilies = []
  // Evaluated transitions live in node.entries. Drop them with their root.
  let expansions = 0
  let searchConfigKey = null

  function resetSearch() {
    root = null
    rootKey = null
    expansions = 0
    searchConfigKey = null
  }

  function begin(frame, extra = {}) {
    const cfg = {...defaults, ...extra}
    const context = createDecisionContext(frame, cfg)
    if (!context) return {stage: 'unavailable', reason: observationIssue(frame)}
    const nextConfigKey = configSignature(cfg) + '|' + cfg.riskAversion
    let configChanged = false
    if (searchConfigKey !== nextConfigKey) {
      configChanged = searchConfigKey !== null
      if (configChanged) warmFamilies = []
      resetSearch()
      searchConfigKey = nextConfigKey
    }
    // The live root also probes the untrimmed input bytes used by assist.
    const key=stateKey(context.state)+'|'+Number(frame.att)+'|'+frame.head.toString('base64')
    const reused=key===rootKey
    let hinted=false
    if(!reused){
      const observed=continuationKey(context.state)
      const match=root&&collectNodes(root).find(n=>n.depth>0&&n.bestEntry&&
        n.state.tick===frame.tick&&continuationKey(n.state)===observed)
      hinted=!!match
      const preferred=match?[match.bestEntry.action.family,...warmFamilies]:warmFamilies
      root=createNode(context.state,0,[],cfg,preferred,frame)
      rootKey=key
      expansions=0
    }
    return {context,cfg,reused,hinted}
  }

  function improve(frame, extra = {}) {
    const startedAt = performance.now()
    const started = begin(frame, extra)
    if (started.stage) return started
    const {cfg} = started
    const budget = Math.max(0, Math.floor(extra.maxExpansions ?? cfg.maxExpansions))
    const maxMs = Number.isFinite(extra.maxMs) ? Math.max(0, extra.maxMs) : cfg.maxMs
    let used = 0
    while (used < budget && root && performance.now() - startedAt < maxMs) {
      const open = collectOpen(root)
      if (!open.length) break
      open.sort((a, b) => nodePriority(b) - nodePriority(a) || a.depth - b.depth)
      // Probe several root actions before spending the remaining budget on a
      // descendant. This prevents a high-upside first command from starving
      // the root alternatives that define the tactical decision.
      const rootProbe = root.cursor < root.actions.length &&
        root.entries.length < Math.min(cfg.rootBreadth, root.actions.length)
      const node = rootProbe ? root : open[0]
      node.actions??=orderActions(node.state,cfg,warmFamilies)
      if(performance.now()-startedAt>=maxMs)break
      const item = node.actions[node.cursor++]
      if (!item) {
        node.closed = true
        continue
      }
      const result = evaluateStateAction(node.state,item.action,cfg)
      if (result.stage === 'predicted') {
        const entry = {action: result.action, result, value: interval(result.oneStep)}
        attachChildren(entry, node, cfg, warmFamilies)
        node.entries.push(entry)
        updateAncestors(node, cfg)
      }
      if (node.cursor >= node.actions.length) node.closed = true
      used++
      expansions++
    }
    const entry = bestRoot(root, cfg.riskAversion)
    if (entry) warmFamilies = [entry.action.family, ...warmFamilies.filter(f => f !== entry.action.family)].slice(0, 6)
    return {
      stage: entry ? 'planned' : 'observe',
      tier: used ? 'incremental' : 'cached',
      action: entry?.action ?? null,
      value: entry?.value ?? null,
      root,
      budget: {used, totalExpansions: expansions, open: collectOpen(root).length,
        elapsedMs: performance.now() - startedAt, maxMs},
      reusedRoot: started.reused, continuationHint: started.hinted
    }
  }

  async function improveAsync(frame, extra = {}) {
    const slice = Math.max(1, Math.floor(extra.slice ?? 1))
    const total = Math.max(0, Math.floor(extra.maxExpansions ?? defaults.maxExpansions))
    let result = null
    for (let used = 0; used < total; used += slice) {
      result = improve(frame, {...extra, maxExpansions: Math.min(slice, total - used)})
      await new Promise(resolve => setImmediate(resolve))
    }
    return result ?? improve(frame, {...extra, maxExpansions: 0})
  }

  return {
    plan: improve,
    planAsync: improveAsync,
    reset() {
      resetSearch()
      warmFamilies = []
    },
    get root() { return root },
    get cacheSize() { return root?collectNodes(root).reduce((n,x)=>n+x.entries.length,0):0 },
    get warmFamilies() { return warmFamilies.slice() }
  }
}

export {stateKey, rootScore}
