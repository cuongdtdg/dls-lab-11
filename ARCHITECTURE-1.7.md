# DLS Lab 1.7 integration architecture

This integration keeps DLS Lab 1.1 as the fast control baseline and adds the
incremental planner as a strategic loop. It does not change gameplay, input
semantics or the actuator safety checks.

## Two-loop execution

When `planner=incremental` is selected, `src/worker.mjs` handles one observed
frame in two ordered passes.

1. `fastRunner` runs the existing planner 1.1 and publishes an intermediate
   response immediately. `live.mjs` keeps this plan active, so joystick
   steering, charge state, button release and feedback monitoring continue.
2. `strategyRunner` runs `incremental-planner-16` on its own retained tree. Its
   result is published after the strategic slice finishes. It never blocks the
   actuator thread.

The strategy runner has its own state because switching a single Runner between
legacy and incremental modes would reset the retained tree on every frame.
Feedback messages are delivered to both runners.

## Feasibility gate

The incremental result carries the original frame tick and control identity.
`ControlCore` still enforces age, epoch, handoff, roster, queue and identity
checks before an action can reach `ArchitecturalActuator`. An incremental plan
that arrives too late remains useful for visualization and diagnostics, but it
cannot replace the active control intent.

The intermediate legacy result is therefore a real fallback, not a synthetic
acknowledgement of the strategic plan. A strategic result becomes executable
only when the existing safety gate accepts it.

## Runner contract

`src/runner.mjs` maps the engine action families to the existing application
contract. The mapping preserves joystick direction, A/B/C key, force, receiver,
target and action phase fields. Additional fields expose the search tier,
expansion count, open-node count, root reuse and value interval.

The incremental result is intentionally summarized before entering `view`.
Internal state buffers, private branch objects and parent links never reach the
dashboard or actuator.

## Application selection

The header planner selector offers `Planner 1.1 · đối chứng` and
`Incremental · thử nghiệm`.

- Replay requests use `/frame?...&planner=legacy` or
  `/frame?...&planner=incremental`.
- Live starts pass the selected planner to `live.mjs`.
- A live session disables planner switching until it is stopped.

The replay endpoint keeps a runner per tape and planner, allowing sequential
replay observations to exercise the retained tree. A backward seek resets the
runner state through the existing tick guard.

## Validation status

The integration tests cover the common Runner contract, ControlCore acceptance
of a fresh incremental command, the worker's fast-fallback then strategic
message order, and the incremental dashboard view. No live game or LDPlayer
session is started by the test suite.

