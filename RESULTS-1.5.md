# DLS Lab 1.5 offline validation

## Scope

This report covers the multi-fidelity planner added after `fe85008`. No
LDPlayer, game session, actuator or live control path was used. The benchmark
uses the first 36 roots in `research/validation/corpus.json` and compares the
new tiers with `decision-core-14.planFrame` under `maxDepth=2` and
`maxTransitions=64`.

## Results

| tier | mean | p50 | p95 | max | deep calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| coarse | 4.47 ms | 3.65 ms | 13.33 ms | 24.48 ms | 0/36 |
| refined | 32.98 ms | 27.34 ms | 88.04 ms | 106.87 ms | 0/36 |
| adaptive | 104.94 ms | 28.91 ms | 384.42 ms | 385.31 ms | 13/36 |
| baseline planFrame | 174.73 ms | 216.40 ms | 304.79 ms | 404.67 ms | 36/36 |

The adaptive tier evaluates a mean of 2.17 detailed candidates after a mean of
17.67 generated commands and 3.39 retained candidates. The retained set is
small because it keeps one family representative and the proposal-feature
Pareto front. The benchmark records action changes relative to baseline for
diagnostic purposes only. It does not label either action as correct because
the alternative action was not executed in the replay.

## Interpretation

The main result is allocation efficiency. The detailed search is no longer
paid for every state, and the median adaptive latency is close to the refined
tier. The tail remains expensive when the refined lower intervals are close
and the leading candidates belong to different tactical families. That is the
intended escalation condition, and it is visible in the report rather than
hidden inside a threshold.

The screen's family and Pareto counts measure search coverage, not tactical
quality. A low count can still omit a useful command if proposal metadata is
wrong. The interval lower endpoint is a risk-aware ordering signal, not a
calibrated probability. The stateful cache is exact-fingerprint reuse only.

## Required next validation

The next offline phase should use held-out roots and score the observed action
only. It should report family selection agreement, interval coverage, rank
correlation, deep escalation precision, and latency by state class. Counter-
factual actions must not be credited from a replay that did not execute them.
Only after that should the planner be connected to DLS Lab 1.1's control path.

