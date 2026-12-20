# DLS Lab 1.7 integration status

## Implemented

- Added planner selection in the web header.
- Replay endpoint supports `planner=legacy` and `planner=incremental`.
- Live start passes the selected planner to `live.mjs`.
- The worker now has a fast legacy runner and a separate incremental strategy
  runner.
- Incremental mode publishes a fresh legacy fallback first, then publishes the
  strategic result after its slice completes.
- `ControlCore` and `ArchitecturalActuator` remain unchanged as the feasibility
  gate and execution layer.
- Incremental diagnostics expose tier, expansions, open nodes, root reuse and
  value interval in the dashboard.

## Integration tests

The suite has 40 passing tests. The integration cases verify

- both planners return the same Runner contract
- an incremental result is accepted by `ControlCore` when fresh
- the worker publishes fallback before the strategic result
- stale strategic results cannot replace the active fallback
- the worker mailbox remains busy from the intermediate fallback until the
  final strategic result
- the dashboard view contains incremental metadata
- existing actuator and 1.1 tests remain green

The replay endpoint was exercised for both planner values on `g6` frame 2383.
It returned the expected planner marker and tactical choice for each path.

The latest local live evidence showed a second integration defect. The
intermediate fallback cleared `busy`, so every incoming frame could enqueue a
new strategic pass while the previous pass was still running. The resulting
queue explains the high plan age and the low action throughput. `busy` now
remains true for the intermediate message and is cleared only by the final
strategy result or an error.

The strategic acceptance gate still rejects a candidate when its capture time
is older than `LIMITS.age` (55 ms), has a future timestamp, or has invalid time
metadata. A rejected candidate is retained only for diagnostics. The active
fallback remains in place and the existing `ControlCore` identity, epoch,
handoff and queue checks remain the final execution gate.

The two newest live records were created before this busy fix and are therefore
historical evidence, not a post-fix result. They contain 516 dispatches,
1,032 decisions, a median decision age of about 2.9 s and a maximum of about
13.4 s in `live-1797699788312.ndjson`. The summary reports 989 expired plans,
zero commits and ten matched joystick samples. This is consistent with the
queueing defect. No new game run was started for this change.

## Safety behavior

The strategic result keeps its original frame tick and identity. It does not
override a plan that fails the existing age, epoch, handoff, roster or queue
checks. The intermediate legacy plan remains active while the strategic worker
is busy.

The strategic result uses the same 55 ms age gate enforced by `ControlCore`.

This phase did not start LDPlayer, send input, modify gameplay or run a live
match. The application is prepared for a manual offline trial.

## Known limitation

The current incremental slice often returns one root candidate under its live
time cap. The dashboard therefore shows the search tier and interval even when
there are few visible alternatives. The actuator remains protected because the
fast fallback path is independent of that strategic result.

