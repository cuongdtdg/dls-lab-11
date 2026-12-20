# Incremental planner offline validation

## Scope

This report validates the planner at `acb7adb` against four fixed paths.

- DLS Lab 1.1 uses `planner.mjs` with `decide(all=true, deep=false)`.
- The forward-model baseline loads `decision-core-14` directly from
  `fe85008` and uses `maxDepth=1`, `maxCandidates=6` and
  `maxTransitions=32`.
- The hierarchical baseline uses the unchanged `hierarchical-planner-15` source
  from `b87db3a`, evaluated with the current `decision-core-14` after its
  state-continuation refactor. It uses adaptive mode, four refined candidates
  and a two-level deep budget of 32 transitions.
- The incremental planner uses `maxDepth=2`, eight screened candidates,
  `rootBreadth=3`, four requested expansions and a 75 ms cap.

The harness uses 18 sequences of six adjacent raw contact frames. Every frame
in a sequence has the same phase and roster count as its predecessor. There are
108 frame decisions in total, spread across the contact, lab1 and lab11 pools
and the free, own-possession and opponent-possession roles.

## Algorithmic invariants

| property | result |
| --- | ---: |
| decisions with an executable result | 108/108 |
| root interval invariant failures | 0/108 |
| state-continuation equivalence tests | passed |
| branch-isolation tests | passed |
| clock identity tests | passed |
| full test suite | 36/36 passed |

The root invariant checks that the returned interval equals the retained root
best entry interval after every slice. The branch test mutates one response
state and verifies that the root and a sibling response remain unchanged.

## Targeted latency

These measurements include model evaluation on the same 108 frames. They are
not an overall system benchmark and exclude device I/O.

| path | mean | p50 | p95 |
| --- | ---: | ---: | ---: |
| DLS Lab 1.1 | 3.63 ms | 1.33 ms | 11.14 ms |
| `fe85008` forward model, one level | 63.59 ms | 52.61 ms | 134.78 ms |
| `b87db3a` hierarchical planner | 65.73 ms | 51.89 ms | 195.91 ms |
| `acb7adb` incremental planner | 79.59 ms | 85.88 ms | 110.57 ms |

The incremental path used a mean of 3.31 expansions per frame because the 75 ms
cap stopped some slices early. It retained a mean of 8.09 open nodes.

## Continuous-sequence reuse

The planner rebuilt the root on **108/108** sequential observations. This is
expected for the current offline setup because the selected action is not
executed between replay frames. The next observed frame therefore does not
match a materialized child state. The result is a real limitation. The tree
retention mechanism works for repeated slices on one state, while temporal
reuse under external actions remains unproven.

The frame-to-frame action result must therefore be interpreted as a fresh
receding-horizon decision with family hints, not as successful subtree reuse.

## Value of additional expansion

Nine independent roots were sliced with budgets of 1, 2, 4 and 8 expansions.
The chosen action changed **13 times across 27 budget transitions**. This shows
that later search can alter the decision. It does not establish that the new
action is better because the alternative was not executed.

The interval width was not monotonic. Some roots narrowed slightly, while
others widened after a deeper branch was added. That behavior is consistent
with the conservative envelope rule, which preserves unresolved response
branches instead of treating deeper search as proof that they disappeared. It
also means the current interval cannot be presented as a convergence metric.

## Action diversity

The incremental choices in the sequence panel were distributed as follows.

| family | count |
| --- | ---: |
| `loftPass` | 42 |
| `cover` | 47 |
| `press` | 13 |
| `groundPass` | 2 |
| `queued` | 4 |

This is a description of selected model outputs. It is not a quality score and
does not show that a shot, pass or defensive choice was tactically correct.

## What was and was not established

Established by this run

- State continuation and frame evaluation agree on one-step intervals.
- Root values are updated after descendant expansion.
- Response states remain independent after caching.
- The clock participates in state identity.
- Search work is bounded by explicit expansion and time budgets.
- Deeper slices can change the selected action.

Not established by this run

- Prediction accuracy for counterfactual actions
- Tactical superiority over the recorded replay action
- Better chance creation, defensive success or match outcome
- Successful subtree reuse across a real executed action
- Calibrated probability interpretation of intervals

Replay cannot label an unexecuted action as correct. The observed action is
reported only as an observational reference, never as an optimality target.

## Readiness conclusion

The incremental planner is ready as an offline research harness. It is not yet
ready to replace the existing application planner. The main blockers are the
absence of proven temporal subtree reuse and the current cost being higher than
the one-level baselines under this configuration.

The next offline phase should connect each planned action to the actually
observed next frame where the action was executed, then measure whether a child
state can be adopted without relaxing clock or queue identity. A separate held-
out panel should score observed-action consistency, branch prediction and
decision latency. Tactical quality should remain a separate evaluation from
algorithmic correctness.

## Reproduction

```powershell
node research/validation/validate-incremental.mjs
node --test test/*.test.mjs
```

The raw data is not committed. The generated machine-readable output is
`research/validation/incremental-validation.json`.

