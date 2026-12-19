# Research-only decision architecture

This directory contains the static review and a pure algorithm model for the proposed decision architecture.

- `decision-architecture-review.md` records the audit of DLS Lab 1.1, external comparisons, assumptions, and verification plan.
- `decision-model-12.mjs` contains data-only primitives for belief states, typed actions, interval values, bounded chain search, replan checks, skill goals, and small-team assignment.

The module is intentionally not imported by the Lab 1.1 runtime. It has no device, game, replay, network, clock, or benchmark side effects.
