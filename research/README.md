# Research-only decision architecture

This directory contains static reviews and pure algorithm models for the proposed decision architecture.

- `decision-architecture-review.md` audits DLS Lab 1.1 and compares external systems.
- `decision-model-12.mjs` contains the first typed-action and interval-search design.
- `decision-architecture-critique.md` revises the design using set-valued belief, SMDP timing, reachable tubes and AND–OR planning.
- `decision-model-13.mjs` contains the revised pure AND–OR event planner and state-ownership helpers.

These modules are intentionally not imported by Lab 1.1. They have no device, game, replay, network, clock, or benchmark side effects.
