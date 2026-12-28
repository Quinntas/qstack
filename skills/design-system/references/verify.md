# Rendered verification

Respect the requested mode, project instructions and available browser tools. Use the project's own authenticated test harness for flows. For static work use a local fixture or the actual rendered screen. When browser verification is blocked, try another supported local route, run independent checks, and label the exact missing evidence. Do not claim the UI passes. Keep captures in a private temporary directory and avoid recording sensitive data, secrets or real destructive actions. Never post artifacts externally unless authorized.

## Choose evidence proportional to the change

- **One control** — baseline, final state and affected neighbors at the reported size, plus relevant pointer, touch, keyboard and constrained-width checks. Compare visible surfaces as well as hit boxes. Inspect focus using Tab. Programmatic focus alone does not prove keyboard reachability.
- **Screen or flow** — complete the main task with realistic content. Check desktop and phone where supported. Include long localized labels, slow data, actual permissions and relevant empty, error, pending, populated, large-data and theme states. Inspect the narrowest supported layout and both sides of actual layout breakpoints. Test the intermediate widths at which content starts to wrap and container queries change. Compare wide screens for unnecessary caps. Verify zoom, font scaling and reduced motion when relevant.
- **Shared primitives or app-wide changes** — map consumers, compare equivalent routes and disparate instances. Recheck portal menus, tabs or dialogs explicitly while open. Verify unrelated layouts survived. For a broad audit use a coarse sweep, then narrow each suspect band. Record routes, states and widths covered. A preset device list leaves gaps.
- **Animation, flicker or reload** — capture a sequence, with initial navigation and warm return, typical and delayed responses. Verify semantic outcomes such as row identity, focus, draft or scroll position, beyond final screenshots. Use the project's traces or video for full navigations and transient effects.
- **Non-web UI** — use platform-native layout, accessibility, interaction and screenshot evidence. The helper below is web-only.

## Bundled helpers

Resolve `scripts/ui.mjs` relative to THIS skill. In the commands replace `<skill>` with the actual skill directory and sample selectors with ones from the app. Node 20+ and the suite runtime are required. A portable copy can point `UI_PROOF_RUNTIME` to the absolute directory containing the installed runtime package and node_modules. The script does not install software or change app dependencies.

```sh
node "<skill>/scripts/ui.mjs" lint "path/to/DESIGN.md"
node "<skill>/scripts/ui.mjs" detect "path/to/changed-component.tsx"
node "<skill>/scripts/ui.mjs" scan "http://localhost:3000/queue" --ready "#loaded" --scope ".toolbar" --target "#actions" --widths 390,1440 --breakpoints 768 --gap 8 --axe
node "<skill>/scripts/ui.mjs" scan "http://localhost:3000/queue" --scope ".toolbar" --widths 320,390 --touch --min-target 44 --gap 8
```

- `lint` uses [Google DESIGN.md](https://github.com/google-labs-code/design.md) on that format only. Inspect summary errors and warnings. `detect` runs [Impeccable](https://github.com/pbakaus/impeccable) in report mode. Static patterns are leads. A local URL checks additional rendered rules. Evaluate each finding against brand, intent and the real app. Never run blind autofixes.
- `scan` opens fresh Chromium contexts at each specified width, adding the breakpoint and ±1 px for each `--breakpoints` entry. `--height` overrides the default. `--touch` emulates mobile and skips hover. Check the reported viewport and page against the one expected, including redirects. Emulation does not establish physical device behavior. Use a unique `--ready` marker tied to the correct data and role. Hidden or ambiguous scope/target is a failed run.
- `--scope` is one CSS selector for a rendered container. Include both neighbors, including outside a component if needed. `--target` selects one control for additional hover and focus captures. Repeat with the adjacent control. `--align` compares inline starts of two or more matching descendants that should share a rail. `--exclude` removes an intentional composite from control and layout checks. First inspect it in isolation and report the reason. Never suppress a finding merely to get a clean exit.
- Set `--gap` in CSS px to the app's minimum independent-control clearance. Without it a pixel-valued `--control-gap` on the scope is used when available. A null minimum means no positive clearance rule was checked. Zero still checks overlap. Use `--min-target` only for an established strict target requirement. It does not implement WCAG exceptions. [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum) tests target size or exceptions independently of design-system whitespace.
- The helper combines DOM rectangles, center hit tests, optional [axe-core](https://github.com/dequelabs/axe-core) at rest and [layout-guards](https://github.com/stavares843/layout-guards) for clipping, reachability, scroll lock and fixed overlays. Inspect axe's incomplete items manually. Rectangles approximate paint. Check actual hover fills, shadows, pseudo-elements, focus rings, clipped ancestors and edge hit tests visually. Overlays, scrolling, intentional overlaps, adjacent segments and inline links can generate false positives. It cannot see every offscreen state, iframe, shadow root or canvas.
- Output goes to a unique folder in the OS temp directory or beneath `--out DIR`. Read summary.json, per-state JSON with selectors, regular PNG and numbered boxes PNG. Numbers map to control IDs in that state. Red indicates a control-level lead. Other findings also appear in JSON. `scan` returns 1 for review findings or moved controls, 2 for a failed run. Zero only covers the checks that ran. Confirm nonempty controls for control checks, expected content and real visual evidence. Resolve or justify each finding in scope.
- On Zappis use the owning app's instructions and local stack. Where available also run the repo's `stack:capture --boxes` on changed screens and read its findings even after success. The dashboard's control gap and chat targets belong to that app. Never assume the legacy frontend or a different product has the same values.

## Interpret gap evidence

In each state, `minimumGap` is the policy and `closestGap` is the smallest measured clearance among sampled pairs with overlapping projections. The JSON includes `pairs` up to 64 CSS px apart or the specified minimum, whichever is larger. Check the IDs for the particular pair the user reported. Without a token, touching controls still produce a review finding. Review inline links and deliberately joined controls separately.

With a pointer and `--target`, the scan also compares two rendered PNGs. `hover-paint-review` flags continuous pixel changes extending from the target across at least half the shared span into a gap up to 64 px. Inspect the regular images to distinguish intentional shadows, animation or scrolling from a hover background that reaches its neighbor. A subtle or partial fill may escape detection. The estimate measures change against the neighbor's box. Repeat for both targets. Geometry changes, missing neighbors and skipped pixel samples need visual inspection.

## Use an existing Playwright flow

Import the absolute path as a file URL (use `pathToFileURL` on Windows). The helpers take the project's own page. Use assertions tied to the specific defect. This example assumes a known populated list which must keep its size on a warm return.

```js
import { pathToFileURL } from 'node:url';
const { capture, observe } = await import(pathToFileURL(skillScript).href);
const state = await capture(page, { scope: '.actions', gap: expectedGap, dir: tempDir, name: 'open' });
expect(state.controls.length).toBeGreaterThan(1);
expect(state.findings.filter(f => f.kind === 'gap')).toEqual([]);
const trace = await observe(page, { anchor: '#list', rows: '#list tbody tr', ms: 750 }, async () => {
  await returnToList();
  await waitForSettledData();
});
expect(trace.states.at(-1).rows).toBe(expectedRows);
expect(trace.states.filter(s => s.rows > 0).every(s => s.rows === expectedRows)).toBe(true);
```

`observe` samples each animation frame in one document through the supplied action and trailing window. It records changes to the anchor box, scroll offsets and optional row count. Choose a stable anchor and check row identity separately when equal-count replacement matters. Use trace/video across document reloads. Match the test to legitimate loading and pagination behavior.

## Final review

For each requested issue distinguish observed pass, remaining defect, intentionally accepted difference and unverified state. Correct in-scope failures and rerun the same conditions. Summarize results succinctly, including measurements for geometry and interaction evidence for behavior. If publishing a UI PR, follow the project's visible screenshot requirements and verify image access.
