---
name: create-ui
description: "Design and implement new or substantially redesigned screens, features, flows, components and responsive interfaces for a specific audience, following the app’s design system and requested parameters. Includes criar tela, refazer dashboard and new mobile experiences. Use design-system for shared foundations and fix-ui for defects or scoped polish."
---

# Build the interface around the task

1. Identify the owning app and read its instructions, PRODUCT.md, DESIGN.md or equivalent, actual tokens, shared components and closest working screens. Inspect the rendered surroundings for integrations. A sibling app's rules may differ. Follow explicit user constraints and approved references. If a system is missing, infer a small coherent set of conventions from nearby work. A new system is a separate deliverable only when in scope.
2. Use [role and composition](references/compose.md) to turn the request into an internal brief. Record who, situation, primary and secondary tasks, risk, devices, density, language, permissions, actual data and visual direction. Infer what you can. Ask only for consequential missing facts. State significant assumptions at handoff. Keep the agent's rationale out of the UI.
3. Choose hierarchy and navigation around a real workflow, including entry, completion, interruption and recovery. Identify the primary action or decision, what is frequent enough to stay visible, and what can wait. Plan the narrow and wide versions together. Preserve feature parity and the current user's context unless explicitly changing them.
4. Build in the existing stack. Reuse a component, then a shared pattern, then extend an existing primitive if compatible. Create a new abstraction only for a real gap. Use existing tokens and idiomatic state, loading, error and routing patterns. Avoid fake controls, invented metrics and placeholder interactions. Distinguish seeded demos from working integrations.
5. Run the [visual refinement pass](references/refine.md) on the rendered result at component and whole-screen scale. Address findings before handoff. Check actual behavior using [verification](references/verify.md), including relevant hover, focus, touch, loading and return states. Cover the design's main risk with a repeatable test when possible.
6. Report what the user can do, what was verified with which devices and states, and remaining limitations. Show appropriate evidence for substantial visual work. Preserve the project's screenshot and PR requirements when a PR is in scope.

For a small component, use only its relevant decisions and states. For a proposed design or critique without implementation, respect that boundary and mark behavioral claims as hypotheses.
