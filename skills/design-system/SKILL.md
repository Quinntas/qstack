---
name: design-system
description: "Create, extract, document or evolve a product design system, brand foundations, semantic tokens, reusable UI components and their interaction contracts. Use for system-wide design decisions, including criar um design system. For a new screen within established rules use create-ui. For isolated defects or a compliance review use fix-ui."
---

# Design a system people can use

Deliver the requested level of work. A brief calls for decisions and rationale. An implementation calls for working foundations, representative states and verification. Keep the scope to the requested app. Do not migrate other apps or redesign existing pages on your own.

## Establish the source of truth

1. Find the actual app entry point, project instructions, product and design docs, styles, component library, variants, examples, tests and approved screens. In a monorepo map which app owns which tokens. Note conflicting sources and trace what renders. Inspect enough real usage to distinguish a convention from an accident.
2. Read [product and design decisions](references/decisions.md). Ground the system in recurring tasks, role permissions, language, input devices and consequences of mistakes. Separate evidence from assumptions. Ask only when missing context could change a major direction and cannot be inferred.
3. Choose the mode. **Extract** records the existing system and flags inconsistencies separately. **Extend** preserves compatibility, introduces the smallest useful addition and checks consumers. **Create** selects a distinct visual direction using relevant task, behavior and visual references. Honor explicit brand and platform constraints.
4. Use the [handoff format](references/handoff.md). Reuse canonical files in place. Ensure an agent starting with just this app can find its product context, token definitions, component examples, exceptions and verification commands. Keep real values in one authoritative place. If exporting them into docs, establish a regeneration or comparison check.

## Prove the decisions

- For implementation, translate decisions into the project's actual theme, shared components, composition rules and states. Illustrate them in an existing showcase or a small local fixture. Include a real task and an awkward state such as long translated labels, dense data or an empty list. Exercise supported themes and inputs.
- Demonstrate that two different screens can reuse the rules while serving different jobs. Check the whole page and control-level geometry. Run [verification](references/verify.md) on the implementation and lint any new DESIGN.md. For docs-only work, check references, available values and internal consistency. State which visual or interaction claims remain untested.
- Close with the canonical paths, distinguishing choices, intentional exceptions, evidence and unresolved questions. Avoid speculative tokens, page-specific overrides masquerading as primitives, or a parallel library of unused components.
