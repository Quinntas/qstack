# Maintainable handoff

Prefer existing repository conventions. For a new system use PRODUCT.md and DESIGN.md at the owning app root, following the split used by [Impeccable](https://github.com/pbakaus/impeccable). Point to deeper references only when needed.

## Product record

Write concise product purpose, scope, primary roles, usage conditions, frequency, main tasks, known failure costs, permissions, language, platform, brand commitments, evidence and unresolved assumptions. Include a role → task → design decision → observable success table. Distinguish inferred priorities from user-tested results. Preserve user edits.

## Design record

Use [Google's DESIGN.md format](https://github.com/google-labs-code/design.md) for new interoperable records. The following is a syntax example only. Choose actual values from the product or the implemented system. When the code owns the values, link its definitions and clearly mark generated copies.

```md
---
name: Counter
colors:
  surface: "#ffffff"
  ink: "#172423"
  primary: "#124635"
typography:
  body:
    fontFamily: system-ui
    fontSize: 1rem
    lineHeight: 1.5
rounded:
  control: 6px
spacing:
  control: 8px
  section: 24px
---
## Overview

Counter staff can recover the current sale after an interruption.

## Layout

The control spacing applies between independently clickable surfaces, including transparent actions. The segmented view selector has a shared border and a single keyboard tab stop.
```

Add specific rules for colors, typography, elevation, shapes, components, good and bad uses. Document visual examples and source paths. Explain motion, breakpoints, responsive behavior and theme exceptions in prose or existing native config. Do not invent token groups the validator cannot understand.

## What to leave behind

- A discoverable entry point mapping implementation paths to semantic names and supported themes. Include examples of which gaps, roles and variants go together. Explicitly name the source of truth when multiple apps coexist.
- For each core pattern, describe the initial, pending, error, empty, long-content and completed states that actually apply. Include keyboard, focus return, touch, behavior after interruption and destructive actions.
- A comparison or test proving reference values match the implementation. Prefer generated exports or the repo's drift tests. A successful format lint only checks the record. For implemented work, inspect rendered token use and compositional spacing through [verification](verify.md).
- State how future changes are approved or versioned if the project already has a process. Preserve intentional differences and record the reason for each exception in scope.
