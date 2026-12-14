# UIR01 independent browser acceptance

Independent reviewer: Codex child agent /root/uir01_acceptance_browser. No business source, repository document or Git changes made by this reviewer. Root implemented the reported repairs.

## Tested source

- Repository: /workspace/scratch/62df5b551299/scb-uir01
- Base HEAD: 7e334fd21f2d5b3e220128b4c64035134a2df7ef, feat/uir01-v2-1-implementation.
- Final acceptance ran with root's uncommitted repairs; it is not an assertion that the old HEAD alone contained those repairs.
- App.tsx blob: bb3656c44059db5797bcc8f34f22f2361f69f3bc
- registration.css blob: d650e4e3165fac242b3063477faec003a8dd30a2
- yuwang.css blob: dd45d6018abb81374e84c270988a9233be959806
- Full dirty-state snapshot and mutation request bodies are recorded in results.json. Bind these blobs to the committed revision before merge.

## Environment and commands

Node 24.22.3; Playwright 1.62.1; headless Chromium 158 at /tmp/chromium. The script starts its own Vite development server on 127.0.0.1:4292, serves the actual admin React source, and intercepts /v1 endpoints with explicitly synthetic fixtures. No production, real API/database, migration or external messages were used. Screenshots and mutations do not demonstrate production authorization or API correctness.

Script: /tmp/uir01-independent-browser.mjs

```sh
UIR01_OUT=/tmp/uir01-independent-browser-accepted UIR01_GRAY=1 node /tmp/uir01-independent-browser.mjs
UIR01_OUT=/tmp/uir01-menu-immediate-accepted UIR01_ONLY_MENU=1 UIR01_NO_FOCUS_FRAME=1 node /tmp/uir01-independent-browser.mjs
```

Final results: 19/19 plus 3/3 passed, both exit 0.

The script allows UIR01_ROOT and CHROMIUM_EXECUTABLE overrides for replay. Default paths were used for this run. TypeScript fixture parsing emitted the Node experimental stripTypeScriptTypes warning, not a test failure.

## Independent scenarios

Four viewports: 1440x900, 390x844, 320x844, 430x844.

1. Select the second team, 祥山联队, then inspect its own detail and rejection confirmation. Whitespace reason keeps the button disabled. Cancel sends no mutation; reopening clears the reason. Confirm sends exactly one REJECT to entry-b with expectedVersion 4 and the entered reason, then shows success.
2. Approve entry-a, receive synthetic VERSION_CONFLICT 409, and reload newer APPROVED version 5 without review capabilities. No false success, stale confirmation or permitted review action remains, and no automatic retry occurs.
3. Validate and open scheduling publication confirmation. Confirmed object is schedule revision 1 / event 11. Cancel sends nothing. Publication 409 changes the server versions to 2 / 12; confirmation closes, publication becomes disabled until validation, and no retry is sent.
4. Closing a slot requires reason plus impact acknowledgement. Cancel sends nothing and reopening resets both. Synthetic HTTP 408 leaves an unknown-result state. Reload preserves the original command ID. Receipt 404 alone does not resubmit. Only explicit original-ID retry sends a second request identical to the first and then refreshes to CLOSED.
5. At 390/320/430, menu opening locks body scroll; resizing to desktop removes the dialog and restores the exact prior overflow value (auto). Resize back and immediate Escape closes the menu and returns focus to the trigger. No mutation occurs.
6. Additional deterministic 390/320/430 regression disables requestAnimationFrame before the second opening, preventing delayed autofocus from running. Escape from the trigger still closes the menu and restores overflow/focus. All 3 pass on the fix.

Every scenario asserts no pageerror. All captured screenshots assert no document-level horizontal overflow. B09/B11 disabled actions additionally assert Figma background rgb(234,240,247) and text rgb(100,116,139).

## Findings and repairs

- B09/B11 disabled confirmation actions initially remained pale orange, unlike the gray Figma state. Functionally they were disabled. Root scoped the gray state to the two confirmation regions. CSS assertions and actual screenshots now confirm the repaired state at all four widths.
- Independent menu exploration found a real opening race: immediate Escape could fire while focus was still on the outside trigger, before the scheduled autofocus. The aside-only listener missed it and the menu stayed open with body overflow hidden. This was not a resize cleanup failure. Isolated prior evidence is /tmp/uir01-drawer-isolate/results.json. Root added a menuOpen-scoped window Escape listener with cleanup; the 19-scenario rerun and three deterministic no-autofocus regressions pass.

## Visual inspection

Actually viewed paired design/runtime PNGs for U07, U08, B09, B10, B11 (390 mobile and 1440 desktop), plus B12 design and stable runtime menu. Also viewed the independently captured fixed B09/B11 gray states, 320 publication/closure confirmation, original-command recovery and menu.

U07/U08 preserve functional hierarchy and readable actions, with differences in native heading placement, card spacing and icons. B09/B11 preserve the complete real workspace (history, private material, slot creation and full sidebar), whereas the candidate drawings simplify surrounding content. B10 retains actual publication entitlement/freeze detail; at 320 width the confirmation is taller than one viewport and requires normal scrolling, with the primary action reachable and successfully exercised. B12 retains the existing dark navigation and all real entries; the white candidate menu proposed unapproved information architecture changes, so that contrast is intentional rather than authorization to remove or merge entries. No reviewed screenshot shows overlapping content, unreadable truncation or the wrong business object after the two gray-state repairs. This is usability acceptance, not a claim of pixel-identical reproduction.

## Evidence to archive

- /tmp/uir01-independent-browser-accepted/results.json (19 scenarios)
- /tmp/uir01-menu-immediate-accepted/results.json (3 deterministic regressions)
- /tmp/uir01-independent-browser.mjs (replay script)
- /tmp/uir01-independent-browser-accepted/second-team-disabled-390.png
- /tmp/uir01-independent-browser-accepted/close-disabled-390.png
- /tmp/uir01-independent-browser-accepted/drawer-390.png
- /tmp/uir01-independent-browser-accepted/publish-confirm-320.png
- /tmp/uir01-independent-browser-accepted/close-receipt-not-found-390.png
- /tmp/uir01-independent-browser-accepted/registration-conflict-reloaded-390.png
- /tmp/uir01-independent-browser-accepted/second-team-confirm-1440.png

Earlier FAILED images and intermediate output directories are diagnostic history, not final acceptance evidence. This reviewer did not independently execute WeChat on a physical device, Figma prototype playback, production integration, database tests, or repository-wide CI; those must be represented only by the other actual checks.
