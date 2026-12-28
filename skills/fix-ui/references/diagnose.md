# Diagnose from what the user experiences

Translate each issue into a falsifiable expectation. Example: in the mobile conversation header, the gap between two independently clickable controls must meet the app's control token and remain visible in both hover states. Keep a record for each annotation. Prioritize wrong recipient or loss of work, blocked tasks, instability and misleading feedback, then polish. Track every requested detail.

## Touching or uneven controls

1. Inspect both elements at rest, hover each separately, tab through them and inspect touch behavior. Mark icon or label ink, painted surface, focus outline, actual clickable region and clipping ancestors. A transparent button can look fine at rest and have zero clearance. Check pseudo-elements, shadows, negative margins, transforms and hit testing at edges. Check padding inside controls separately.
2. Identify the relationship. Icon and label within one action, two independent buttons, adjoining segments, toolbar groups and page gutters have different rules. Read resolved values at this width and theme. For side-by-side controls with overlapping vertical ranges measure the right-hand rectangle's left minus the left-hand rectangle's right. Use bottom-to-top for rows. Compare the painted state to the rectangle. A positive center distance says little about edge clearance.
3. Inspect grid tracks, flex distribution, padding, line boxes, min dimensions, absolute positioning, nested wrappers, inherited component defaults and hidden siblings. Toggle one contributing declaration and remeasure. Look for margins compensating for a parent mistake. Use the existing pattern or token. Maintain reachable targets.
4. Check the same action on another route and at widths where the group wraps. Record actual measurements before and after. Verify intentional exceptions manually. A clean detector result is irrelevant if the right state or component was absent.

## Other recurrent failures

| Symptom | Decisive inspection |
|---|---|
| Off-center icon or inconsistent rails | Compare header, title and control starts with the equivalent screen. Check the SVG viewBox, stroke weight, optical center, baseline and padding independently. |
| Clipped or orphaned label | Find the first constraining ancestor, inspect min-content, wrap rules and computed line height. Exercise translated text, font loading and zoom around the first failing width. Preserve access to full names and critical numbers. |
| Whole page scrolls or adjacent card stretches | Trace available height from viewport through flex/grid min sizes, stretch and scroll owners. Check sticky footer, keyboard and safe areas. Hiding overflow can make the task unreachable. |
| Blank flash, table repopulation or bouncing tabs | Compare cold entry with a warm return via another route. Sample row counts, first visible stable item, anchor position, skeleton height, query key, pagination and requests. Investigate a cached default page replacing a measured size. Repeat with delayed data and at a second height. |
| Chat jumps or draft vanishes | Track visible message ID and offset when older history prepends, when media resolves and after focus returns. Distinguish pending, confirmed and failed sends. Confirm one send yields one visible result, correct account and preserved retry state. |
| Narrow mobile guide or sidebar fails | Check the exact device, orientation, input and text scale. Inspect portal placement, stacking, focus return and scroll lock. Tap the same location twice in a safe fixture to test unintended actions. |
| Brand changes in dark mode | Compare computed color, SVG inheritance, inversion and asset selection in each theme. Preserve original brand assets. |
| Busy or generic design | Check whether controls compete, content lacks a clear purpose or the wrong role sees options. Compare alternatives using the same real content. Keep a local polish request local. |

When data is sensitive, use representative local fixtures. Keep traces private. Do not reproduce a destructive or externally visible action with a real account solely to collect evidence.
