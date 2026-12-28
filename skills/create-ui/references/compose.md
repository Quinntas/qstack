# From persona to screen

Build a short scenario from evidence. A useful form is “While doing ___, this person needs ___ before they can ___, and a mistake would ___.” Separate expertise with the job from familiarity with software. Capture role, permissions, frequencies, interruptions, input method, viewport, locale, brand, data source, feature flags, existing conventions and explicit user parameters. Never turn a persona into a stereotype.

| Situation | Consequence for the interface | What to verify |
|---|---|---|
| Seller switching between a phone conversation and a physical counter | Preserve draft, customer and sending session. Keep frequent freight calculation reachable from either context. Place management settings elsewhere. | Send once, resume a draft, check a second tap after transition cannot trigger an unrelated action. |
| Manager reviewing a period | Make date range, units, owner, exceptions and path to detail visible. Use real comparable values with stable columns. | Change the period and confirm totals, list, filters and labels agree. |
| Configuring a workflow | Show sequence, branches and the customer's resulting message. Reveal optional controls when meaningful. | Preview a long message, an incomplete branch, an ending, a validation error and a safe retry. |
| Experienced operator processing a queue | Prioritize scanning, compact comparisons, current scope and keyboard access. Keep controls discoverable. | Retain selection, scroll and filter after drilling into an item and returning. |
| First-time visitor deciding whether to try a product | Lead with a specific value and credible evidence. Let the visitor see the product or outcome early. | The main action is findable without reading internal terminology. Never fabricate claims or logos. |

Select a relevant model by task. [WhatsApp](https://www.meta.com/design-at-meta/blog/whatsapp-user-interface-update/) illustrates thumb reach, [Linear](https://linear.app/now/behind-the-latest-design-refresh) stable header structure, [Flighty](https://developer.apple.com/news/?id=970ncww4) glanceable status, and [Wise](https://wise.com/us/send-money/) explicit amounts and fees. Borrow the useful interaction, then adapt to this product's permissions, vocabulary and platform. Preserve brand identity.

## Compose before decorating

- Rank content by the decision it supports. Lay out the main object and real actions first. Model the shortest frequent path and the most costly mistake. Keep consequential scope next to the action. An unreadable or hidden frequent action is a failure even on a visually sparse screen.
- Use a table for comparison, a list for repeated actions, a detail pane for context, a dialog for a bounded decision. Pick by the user's task. Put filters, buttons and titles on predictable rails across related routes. Align equivalent control surfaces and visible text starts. Avoid accidental equal-height coupling between unrelated panels.
- Decide which pane scrolls. Use available width for previews, work areas and comparison. Constrain reading measure independently. On phones preserve task order, touch reach and access to necessary secondary actions. Verify the composer above the keyboard and check sticky bars near the end of content.
- Enumerate real states and backend capabilities. Preserve entered data during recoverable errors. Match placeholders to final geometry. Bind visible data to its actual unit, denominator and time scope. Check destructive actions for reversibility and make irreversible consequences explicit.
- For repeated operations test immediate feedback, delayed response, empty state, failure and retry. For permissions test both roles. Designers' intuition can guide a hypothesis. Claim user comprehension only with evidence from actual users.
