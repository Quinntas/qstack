---
name: fix-ui
description: "Diagnose, audit, repair or polish an existing UI. Use for ugly or AI-looking screens, browser annotations, touching buttons, gaps, alignment, clipping, responsive problems, flicker, broken interactions and design-system compliance, including corrigir espaçamento or ajustar tela. Keep an audit read-only unless asked to fix. For new feature flows use create-ui."
---

# Repair the reported experience

Determine scope first. A local repair preserves the surrounding design. A polish request allows visible improvements within its scope. A read-only audit returns evidence and priorities without edits. A design-system audit compares the requested app with its own rules. Do not silently expand one into a redesign.

1. Read the actual request and comments. For a batch, keep a one-to-one checklist of annotations, affected states, expected result and evidence. Find the owning app, relevant design docs, tokens, comparable screens and implementation. Identify who is affected, what they are trying to do, and what must remain unchanged.
2. Reproduce on the reported route, role, data, device, theme and interaction sequence. Capture the baseline before editing. Inspect the user's image or annotation when available. For a vague critique, use [visual refinement](references/refine.md) and name the visible failure. A clean resting screenshot cannot invalidate a report about hover or return navigation.
3. Follow [diagnosis](references/diagnose.md) to isolate the cause. For geometry complaints use [verification](references/verify.md) to record actual boundaries, expected relationships and state. For movement, inspect intermediate frames. For a behavior problem assert the outcome and preserved state. If unable to reproduce, narrow the conditions and distinguish a hypothesis from a confirmed fix.
4. Fix at the source with the least disruptive change. Inspect consumers before changing a primitive or token. Check other instances of the same pattern within scope. Preserve intentional compact groups, unrelated working features, responsive behavior and identity. For high-impact recurring defects turn the failing case into a regression test that fails before and passes after when possible.
5. Replay the exact reproduction. Compare before and after using equivalent content, width and state. Check adjacent breakpoints, neighboring controls and an unaffected consumer for shared changes. Inspect the actual evidence and resolve in-scope failures. Cite observed values and name any residual risk or unverified condition. Never substitute compilation, CI or a successful capture for the user's acceptance criterion.

**If the user repeats a complaint**, reopen the diagnosis. Compare the original evidence with the last change. Confirm the running build and affected element. Change one condition at a time and instrument the previously unobserved layer. A second recurrence warrants a minimal failing test or recording of the entire flow and an explanation of why the earlier check passed. Avoid cycling through arbitrary spacing values.
