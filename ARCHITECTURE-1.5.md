# DLS Lab 1.5 decision architecture

This document describes the implementation added after `fe85008`. It is a
research branch. DLS Lab 1.1 and the commit used as its baseline remain
unchanged.

## Design decision

The planner now treats computation as a fidelity budget rather than as one
uniform search. A decision has three explicit tiers.

1. **Screen** uses the already generated DLS action menu and proposal metadata.
   It removes duplicate commands, keeps one representative for every tactical
   family, then keeps the non-dominated set under a lexicographic feasibility
   ordering. This tier is an ordering aid. It does not claim that a discarded
   action is impossible to win.
2. **Refine** calls `forwardAction` only for the retained candidates. The
   detailed one-step interval is ranked by lower value, interval width and
   unresolved branch count. The lower endpoint is used for risk-aware choice.
3. **Deep** calls the existing `planFrame` search only if the refined result is
   close, the caller explicitly requests `mode: 'deep'`, or the state is marked
   urgent. This keeps the authoritative DLS transition and response model in a
   single place.

The public entry point is `src/hierarchical-planner-15.mjs`.

```js
import {adaptivePlan} from './src/hierarchical-planner-15.mjs'
const result = adaptivePlan(frame, {
  mode: 'adaptive',
  coarseCandidates: 10,
  refineCandidates: 4,
  deepCandidates: 4,
  deepDepth: 2,
  deepTransitions: 64
})
```

`mode: 'coarse'` returns the cheap action immediately. `mode: 'refined'`
suppresses the deep tier. `mode: 'deep'` forces the existing full search.
`createAdaptivePlanner` caches only an identical observable state fingerprint.
A changed tick, selected player, input packet, ball state or selected-player
motion invalidates the cache.

## Mathematical interpretation

For a state `s` and generated action set `A(s)`, screening computes a partial
ordering from observable proposal features

```
g(a) = (feasible, open, proposalValue, edge, progress, -risk, -duration)
```

The Pareto front is used only to reduce the expensive evaluation set. For an
action with detailed response branches `b`, `forwardAction` supplies the
interval

```
V_1(a) = [L(a), U(a)]
```

The refined ranking uses increasing `L(a)`, decreasing interval width, and
fewer unresolved branch markers. If the lower-value margin between the first
two valid candidates is below `refineMargin`, the deep search is requested.
This is a computation policy, not an assertion that the interval is a
calibrated probability.

## Resource allocation

The cheap tier is linear in the generated menu. The detailed tier is bounded by
`refineCandidates` calls to `forwardAction`. The deep tier is bounded by the
existing `maxDepth`, `maxCandidates`, `maxTransitions` and world-tick limits in
`decision-core-14`. The caller can therefore return a valid coarse decision
before spending additional time, then use a later observation to replace it.

The implementation does not run parallel work internally. Parallel workers
remain an outer scheduling option because shared engine caches and deterministic
replay evaluation should not be made implicitly concurrent. The stateful
wrapper only reuses an exact observable state, so it does not reuse a stale
action after a handoff or a new input packet.

## What remains authoritative

The detailed transition, contact, response, possession and tactical interval
logic still comes from `decision-core-14` and its forward-state modules. The
new tier does not approximate those mechanics a second time. This avoids a
second, silently divergent physics model. A future model may add a cheaper
kinematic predictor, but it must be checked against the same state and command
identity before it can replace `forwardAction`.

## Static limits and later validation

The screen cannot prove optimality. The interval width is model uncertainty,
not a measured probability. A deep result still describes only the response
branches represented by the current engine model. The implementation has not
been connected to the actuator or LDPlayer.

The next validation stage should use held-out replay roots and report, for each
tier, decision latency, chosen-family changes, lower/upper interval coverage,
candidate coverage, and deep-search escalation rate. It should compare the
same roots against DLS Lab 1.1 and the `fe85008` planner. Replay must only be
used to score predictions for the observed action, never to claim that an
unexecuted counterfactual occurred.

## Scientific basis

The tiered approach follows the established model-hierarchy idea in predictive
control, where a cheap model can allocate computation and a detailed model is
reserved for decisions that need it. It is also compatible with hierarchical
planning systems that separate a fast low-level controller from a slower
high-level planner. These references motivate the allocation pattern, while
the DLS transition semantics remain repository-specific.

