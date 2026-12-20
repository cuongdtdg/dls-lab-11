# Research-only decision architecture

**Current entry point** — [Offline validation of model 14](validation/README.md) reports the first replay, invariants and CPU measurements, with the changes made after 8392cde. [Static handoff](static-handoff-14.md) records the original API and assumptions at that baseline.

This directory contains static reviews and pure algorithm models for the proposed decision architecture.

- `decision-architecture-review.md` audits DLS Lab 1.1 and compares external systems.
- `decision-model-12.mjs` contains the first typed-action and interval-search design.
- `decision-architecture-critique.md` revises the design using set-valued belief, SMDP timing, reachable tubes and AND–OR planning.
- `decision-model-13.mjs` contains the revised pure AND–OR event planner and state-ownership helpers.
- `dls-forward-model-map.md` maps recovered DLS engine functions into the conditional forward model and marks unresolved arbitration.
- [Forward model 14](forward-model-14.md) documents the offline implementation, state transitions, scenario bounds and unresolved assumptions. No runtime validation has been performed for this revision.
- [Two-team responses and tactical search](tactics-14.md) updates model 14 with opponent possession, role assignment, dynamic delivery screening, paired regret, search budgets and deferred validation criteria.

These modules are intentionally not imported by Lab 1.1. They have no device, game, replay, network, clock, or benchmark side effects.



