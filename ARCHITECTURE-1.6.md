# DLS Lab 1.6 incremental anytime planner

This branch follows `b87db3a` without replacing DLS Lab 1.1. It addresses a
structural limitation of the previous planner. The previous tier reduced the
root menu, then called `forwardAction(frame, action)` independently. Every
candidate therefore started from the same root and no descendant work could
be inherited by a later refinement.

## State-continuation API

`decision-core-14.mjs` now exports `evaluateStateAction(state, action,
config)`. It uses the existing DLS response menu, contact simulation,
exposure envelope and interval backup on a private state that already resulted
from an earlier transition. `forwardAction` delegates to this function, so the
old and new entry points share one transition implementation.

## Incremental search

`src/incremental-planner-16.mjs` keeps a tree of private state nodes.

- Every node stores the materialized DLS state, screened action list, evaluated
  action entries, child branches and its current interval estimate.
- One expansion evaluates one action and attaches all response states as child
  nodes. Later slices choose an open node by an optimistic priority and expand
  it without rebuilding the root frame.
- A transition cache is keyed by the full state fingerprint and command. It
  cannot return a transition for a different observed state.
- When a later observation exactly matches a previously materialized child
  apart from the tick number, the child becomes the new root. Its subtree is
  rebased instead of discarded. If no match exists, only family-order hints
  survive and a new root is built.
- `plan(frame, {maxExpansions})` is deterministic and bounded by expansion
  count. `planAsync` executes the same work in explicit slices and yields
  between slices. This is orchestration, not hidden parallelism.

## Interval and risk model

For each action branch the authoritative model provides an interval

```
V_b = [L_b, U_b]
```

An unexpanded child keeps the interval already returned by the immediate
transition. An expanded child replaces it with the discounted child interval

```
gamma_b * [L_child, U_child]
gamma_b = 2 ^ (-duration_b / halfLife)
```

The action envelope is the minimum lower endpoint and maximum upper endpoint
over its response branches. This preserves the current worst-case interval
semantics. The root selector uses

```
J(a) = L(a) + rho * (U(a) - L(a))
```

where `rho` is `riskAversion` and defaults to `0.25`. The positive spread term
keeps the selector from treating every uncertain action as a reason to wait or
carry. It is an explicit utility parameter, not a probability.

## What is and is not hierarchical

The hierarchy now shares actual state transitions across levels. The screen
orders candidates, the detailed tier creates state branches, and later tiers
expand those branches. The screen still has no optimality certificate. It may
omit a useful action when proposal metadata is incomplete. The detailed and
deep tiers remain authoritative only for the engine mechanisms represented by
`decision-core-14` and its response modules.

Opponent reactions are not invented by this planner. They come from the
existing `simulateResponse` branches. A future model may add a cheaper
opponent-response bound, but it must preserve the interval envelope when the
bound is uncertain.

## Resource policy

The caller controls work with `maxExpansions`. A first slice can return a
feasible action. Subsequent slices improve the same tree. Receding-horizon
updates can adopt a matching descendant, otherwise they safely restart from
the new observation while retaining only non-stateful family hints and the
state-keyed transition cache.

This design is motivated by incremental and anytime search work. D* Lite
describes reusing information across similar search tasks in
[the AAAI paper](https://ocs.aaai.org/Library/AAAI/2002/aaai02-072.php).
Anytime Dynamic A* combines bounded-suboptimal anytime improvement with
incremental repair in
[the ICAPS paper](https://publications.ri.cmu.edu/anytime-dynamic-a-an-anytime-replanning-algorithm).
The DLS implementation uses the principle of retained state and bounded
improvement, while its transition semantics remain repository-specific.

## Validation boundary

This branch has unit coverage for state-continuation equivalence, retained
expansions, async slicing and cache invalidation. It has not run LDPlayer,
gameplay, replay scoring or a full benchmark in this phase. Those checks must
measure prediction accuracy and decision quality separately. A lower latency
or an action-family change alone cannot establish a better tactical decision.
