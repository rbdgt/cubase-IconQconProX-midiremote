# HANDOFF — read this first to resume

Single source of truth for picking this project up in a fresh context.

**This file is rewritten, never appended to.** Dated history and earlier status sections live in
`docs/session-log.md`; issues and the hardware validation table live in `docs/prox-bug-log.md`;
the roadmap is `NEXT STEP` below.

## Status (last validated 2026-12-31)

- Branch `main` == `origin/main`, repo head `9eecb62` (docs only).
- Deployed script: `Local/icon/qcon-pro-x/icon_qcon-pro-x.js`, build `2AFC308B...428A43D8`
  (448 615 bytes), device `iCON QCon Pro X`. Build history: `docs/session-log.md`.
- Green: `npm run tsc` 0, `npm run verify` 27/27, `npm run smoke` 3/3.
- Open bug-log items: **none**. Only `wontfix` API/hardware rows remain (P1-P7, P9-P11, P13, P15).
- Surfaces: `iCON QCon Pro X` (main unit) + QCon Pro XS extender. The Pro X is a definition on the
  MCU engine; every surface builds through `src/entry.ts`; options live in the definition (the old
  global config is gone).
- Also `Doepfer Drehbank` (simple engine, `src/surfaces/doepfer_drehbank/`): 128 absolute knobs
  (CC 0-127, ch 1), input-only detection with `alternatives`. Mastering layout still to be decided -
  see NEXT STEP.
- The CC121 is a separate script outside this repo (`D:\_THE LAB\Steinberg_CC121.js`) and is still
  not under version control.

## NEXT STEP (immediate)

Nothing is in progress. Pick one:

1. **Deferred API 1.3 feature** (probe results and feasibility: `docs/api-1.3-opportunities.md`):
   - **DirectAccess numeric readouts** - `convertParameterProcessValueToPlain()` +
     `getParameterDisplayUnits()` (probe: selected-track volume -> `-4.20` dB) on the scribble
     rows; affects `ChannelTextManager` and `mapping/encoders/page-configs.ts`. Medium.
   - **`canPerform()` gating** - the availability *report* is in use
     (`src/mapping/commandAvailability.ts`), the gating/skipping is not. Natural target: the
     hidden `buttons.number` visibility-preset bindings in `src/mapping/control.ts`. Small.
   - **`getObjectTypeName()` self-checks** - log when a mapping target is unexpected. Tiny.
   - (`mPluginManager` plugin browser: declined 2026-12-19, dropped from the roadmap.)
2. **Housekeeping** - get the CC121 script under version control; optional per-plugin page-count
   table for the Plug-In page (P1: the API exposes no page count).
3. **Toolkit / engine** - see `docs/authoring.md` "Roadmap / known limitations": the simple engine
   lacks LED-ring encoders and touch-write, every bundle ships both engines, long-term one
   capability-driven engine. Revisit a repo split only when 3+ surfaces are actively developed.
4. **Doepfer Drehbank mastering layout** - the surface is live (128 knobs + detection, placeholder
   master block: Stereo Out volume/pan, Control Room monitor level). The fixed mastering layout
   waits for the Stereo Out insert-chain list (plug-ins + slots), then either RCE-page banks
   (`mParameterBankZone`) or Mapping Editor assignments. Reminder: insert plug-in parameters are
   **not** addressable by name in the API - only as 8-wide RCE pages.

**Closed 2026-12-31** (bug-log validation row of the same date): P8 (Gate strip bank - jog-wheel
scrolling works as intended, scratched), P12 (jog-wheel freeze during playback - not observed
since), P14 (Shift + Prev / Shift + Next verified), P16 (encoder acceleration accepted as-is for
Pro X and CC121). No bug-log item is open.

## Suggested first command when resuming

```
git checkout main && git pull
npm ci
# re-create .api/v1 from Cubase 16 if missing (see Environment setup)
npm run tsc          # must be 0, no output
$env:CUBASE_DRIVER_SCRIPTS_PATH="$env:TEMP\cubase_export_test"; npm run build   # must be EXIT 0
npm run verify       # 27 checks
npm run smoke        # every bundle in dist (Pro X + examples)
```
Then see **NEXT STEP (immediate)** above for the roadmap.

## Environment setup (fresh machine / fresh context)

1. `npm ci` (runs `patch-package`).
2. **SDK (API 1.3):** copy the Cubase **16** type definitions into the gitignored `./.api/v1`:
   ```
   C:\Program Files\Steinberg\Cubase 16\midiremote_factory_scripts\.api\v1\
     -> <repo>\.api\v1\{midiremote_api_v1.d.ts, midiremote_api_v1.js, package.json}
   ```
   `tsconfig.json` maps `midiremote_api_v1` to `./.api/v1/midiremote_api_v1` (**the file**, not the
   directory): Cubase 16's `package.json` has no `"types"` field, so a directory mapping silently
   resolves to nothing and every `MR_*` type goes missing.
3. **Export path:** `.env` is gitignored (see `.env.example`). This machine:
   `C:\Users\robin\Documents\Steinberg\Cubase\MIDI Remote\Driver Scripts` (contains `.api`, `Local`,
   `Public`; Documents is **not** OneDrive-redirected). `CUBASE_DRIVER_SCRIPTS_PATH` is commented out
   there on purpose — builds only export when it is set (inline or uncommented).
4. **A/B baseline:** `..\_baseline\prox-pre-migration.js` (SHA256 `1DBE08E6…B9CC`), byte-identical to
   the pre-migration script (no longer installed in `Local\icon\qcon_pro_x\`; removed at the cut-over
   2026-12-14).

## How to build / test

- Type-check: `npm run tsc` (expect 0 errors, no output).
- Build all: `npm run build`. Build one surface: `$env:ONLY="qcon-pro-x"; npm run build`
  (works for simple and `mcu` surfaces; accepts `<vendor>_<device>` or the device folder).
- Watch: `npm run dev`. Reload in Cubase: MIDI Remote panel → **Reload Scripts**.
- **Deploy:** builds only export when the path is set:
  `$env:CUBASE_DRIVER_SCRIPTS_PATH="C:\Users\robin\Documents\Steinberg\Cubase\MIDI Remote\Driver Scripts"; npm run build`
- **After deploying / reloading a script:** in Cubase, reload the scripts and — if the encoder views look dead
  (everything stuck on the initial `Pan` view) — **refresh the remote device(s) or restart Cubase** first.
  In-place reloads in a long-running session can leave the mapping wedged on the initial sub page
  (bug log P15, same class as S7/P4/P12/P13) — it is not a script bug.
- **Safe during dev:** `$env:CUBASE_DRIVER_SCRIPTS_PATH="$env:TEMP\cubase_export_test"; npm run build`
  (dotenv does not override an already-set env var).
- **Regression invariant (no hardware needed):** count `makeValueBinding` / `makeCommandBinding` /
  `makeActionBinding` / `makeSubPage` / `makeHostValueVariable` in
  `dist\icon\qcon-pro-x\icon_qcon-pro-x.js` and compare with
  `..\_baseline\prox-pre-migration.js`: migration parity was 28 / 42 / 21 / 19 / 8. After the S2 fix
  the expected counts are 28 / **40** / 21 / 19 / 8 (the two removed `makeCommandBinding` call sites
  are the fader-touch `Meters: Reset` bindings).
- **Offline verification (no hardware):** `npm run build` then `npm run verify` runs
  `scripts/verify-bundle.mjs`. It loads `dist\icon\qcon-pro-x\icon_qcon-pro-x.js` in a Node `vm`
  whose `midiremote_api_v1` is a recording mock (nested Proxy host stubs, so every host value has a
  traceable path such as `…makeMixerBankZone("Stereo Out")#1.…makeMixerBankChannel()#1.mValue`) and
  asserts the invariants: driver identity + port detection, S2 (no fader-touch command binding),
  S3 (distinct per-channel main VU meters), S6 (`Stereo Out` zone), C4 (meter clamp = segment 12 for
  `0xd`, exercised by driving the VU callback and checking the outgoing MIDI bytes), S1 (Channel L/R
  unscoped bank shift + non-Shift sub-page navigation). `node scripts/verify-bundle.mjs <bundle.js>`
  verifies any bundle; `..\_baseline\prox-pre-migration.js` is the negative control (10 checks fail,
  exit 1, runtime command bindings 62 vs 45 = the 17 removed `Meters: Reset` bindings). The mock's
  `mDefaults` return 8 send slots / 4 cue channels; the script does not need Cubase or the `.api`
  files.
- **Generic bundle smoke check (no hardware):** `npm run smoke` (`scripts/smoke-bundles.mjs`) loads
  every bundle in `dist/` against the same recording mock (`scripts/mock-midi-remote-api.mjs`,
  extracted from `verify-bundle.mjs` 2026-12-27) and fails if a bundle throws while building its
  mapping, creates no device driver, sets up no port detection, or binds nothing. Surface-agnostic
  (Pro X + the example surfaces) — the check for new custom surfaces;
  `node scripts/smoke-bundles.mjs <bundle.js>` checks specific bundles.
- **CI (`.github/workflows/build.yml`):** on push/PR runs `npm ci`, `npm run build`,
  `npm run verify --if-present` and `npm run smoke --if-present`, then uploads `dist/` as the `dist`
  artifact (Node 20, windows-latest, actions checkout/setup-node/upload-artifact v7). `npm run tsc`
  is not in CI (it needs the gitignored `.api/v1` SDK types).

## Gotchas / notes

- **PowerShell `**` is not recursive.** Use `Get-ChildItem -Recurse -Filter *.ts` for greps.
- **`@swc/core` is required for the ES5 target** and is now declared (exact `1.3.26`, the version the
  committed lock always resolved). Without it, `npm run build` fails with
  `@swc/core is required for es5 target`.
- **Bundle hashes are toolchain-sensitive.** The validated artifact on disk (`D2A4EE2E…0A4C`) was
  built while an undeclared, newer `@swc/core` happened to be installed; a rebuild with the pinned
  1.3.26 (`88F158B4…A8E6`) differs *only* in SWC helper identifiers (`_array_like_to_array` →
  `_arrayLikeToArray`, …) — check with
  `git diff --no-index <live.js> dist/icon/qcon-pro-x/icon_qcon-pro-x.js`. Use the binding
  counts (migration parity 28/42/21/19/8; current 28/**40**/21/19/8 after the S2 fix), not the hash,
  as the regression invariant.
- **esbuild 0.19.5 rejects `const`→ES5** when invoked directly; `tsup` works fine with
  `target: "es5"` — always build via `npm run build`/`npx tsup`.
- `MR_CustomValueVariable`/`MR_Value` don't exist — the SDK type is `MR_SurfaceCustomValueVariable`.
- **Export path:** this repo exports `Local/icon/qcon-pro-x/icon_qcon-pro-x.js` (slugified, device
  `iCON QCon Pro X`). Older/pre-migration builds installed into `Local/icon/qcon_pro_x/` (underscore)
  with the same device name — never let two scripts declare the *same* device name.
- `detectionUnit.mPlatformFilter` is a **property** (not a method) and belongs to the detection
  *unit*, not the port pair.
- `.env`, `.api/`, `dist/`, `node_modules/` are gitignored — recreate `.env`/`.api` on a new machine.
- **Bug log S7 (extender input dead while feedback worked) was stale Cubase state, not a script bug:**
  resolved 2026-12-14 by clearing the qcon `*_globalmappings.json` user settings, removing/re-deploying
  the script, restarting Cubase and letting it re-detect the device. If it recurs, repeat that reset
  and check the port assignment (`Input 1 - Extender` ↔ `iCON QCON Pro XS1 V2.08`).
- **Hardware results (2026-12-14, Cubase 16):** S2–S5 and C4 confirmed good; both surfaces (Pro X +
  QCon Pro XS extender) work with the bug-fix build `6DD0EE03…2C9B` (v2 name). The cut-over build
  `59B70C56…DB82B` only renames the device to `iCON QCon Pro X` (no binding changes).
- **LED brightness is binary on the Pro X (probed 2026-12-18):** note-on velocity does not dim the
  LEDs — velocities 127, 96, 72, 64, 48, 32, 16 and 1 on notes 40-47 (encoder-assign row) all lit at
  full brightness. So no "half power" LED state via MIDI. Software blinking was also prototyped
  (`probe/led-blink`, `a9260fc`..`da15c33`): it works as a steady ~4.6 Hz blink via `page.mOnIdle`
  (~9.1 Hz; engine idle ~11 Hz; `makeRepeating()` fires once and never repeats on Cubase 16), but
  the clocks are too slow/jittery for a dim illusion. All measurements + the blink recipe:
  `docs/led-blink-findings.md`. Blinking is now used on `main` for the transport **Record** button
  and the per-channel **record-enable** buttons — both blink only while recording is actually
  happening (blink gate on `mStart && mRecord`; `LedButton.setBlinkWhenOn(true)` +
  `src/midi/ledBlink.ts`). The XS occasionally ignored one LED message for its strip-8 record LED
  (extender note 7) when 3+ LEDs blinked — mitigated by duplicate sends, rotated send order and a
  re-assert on the `timerUtils` idle tick (hardware-validated 2026-12-18). The velocity probe also
  showed that `devices[0]` is the **extender**
  (`options.devices = ["extender", "main"]`) — pick the main via `ports.isExtender`.
- **Cubase's Duktape is ES5:** `Array.prototype.find` (and other ES6 methods) do not exist at runtime
  (`TypeError: undefined not callable (property 'find' of [object Array])`) — use loops / `filter`.
- **API 1.3 probing quirks (learned 2026-12-14):** never *read* a host callback slot (`page.mOnActivate`)
  back — Cubase throws `Error: DukValue is uninitialized (line 112)` and aborts the script load; only
  assign it. `console.log` output shows in the Script Console's *Log Messages* tab (not *Error
  Messages*). Host version = `mDefaults.getAppName()` + `mDefaults.mAppVersion.getVersionString()`.
- **Side note (not yet done):** the visibility-preset bindings in `src/mapping/control.ts` use
  `buttons.number`, which on the Pro X are the hidden, un-MIDI-bound default buttons (and the probe
  showed `Channel and Rack Configuration 1` has `canPerform() === false`). Candidate cleanup /
  re-purpose.
- **User-mapping overrides beat the script (2026-12-19):** Cubase's MIDI Remote mapping editor saves
  per-device overrides into `…\Steinberg\Cubase\MIDI Remote\User Settings\icon_qcon-pro-x_<hash>_globalmappings.json` (a `UserMapping`/`HostBindings` entry). A stray manual binding of
  `Windows / User Interface Scaling: Decrease` to the XS encoder-8 value (SurfaceElementValue on the
  8th PushEncoder) there replaced the script's Pan binding for channel 8, and re-deploying the script
  does not remove it. Fix: with Cubase closed, delete that `*_globalmappings.json` (backup kept at
  `…\Steinberg\Cubase\icon_qcon-pro-x_globalmappings.broken-20261219.bak`) and reopen Cubase. Check
  that file first whenever a single control "stops working" after fiddling in the mapping editor.
- **UI scaling control (2026-12-19):** the Cubase key commands are `Windows` /
  `User Interface Scaling: Increase` and `Decrease`. `MR_CommandBinding` cannot be triggered from
  script code, so the commands are bound to hidden surface custom value variables on the shared
  `MR_DeviceSurface` (`Device.surface` now exposes it) and are pulsed with `setProcessValue(1)` →
  reset to `0` after 75 ms (150 ms step spacing) from `timerUtils` timers (proven on hardware).
  Input is a custom value variable (`uiScaleEncoderRaw`) bound **absolute** to the XS encoder 8's
  CC 23 on the extender input port; decode raw CC: `1..63 → +(raw)`, `65..127 → -(raw - 64)`.
  **Hardware fact:** the Pro XS encoder sends one CC message per TWO physical detents (CC 1 CW,
  CC 65 CCW; pan on that encoder also moves every two detents; all bindings on CC 23 see the same
  events — measured with probes). One pulse per CC unit (one scale step per CC event); do NOT
  multiply the pulses per CC (build 10 `DETENTS_PER_CC = 2` made the second detent jump two steps).
  The relative-signed-bit decode is a dead end (only fires every two CC units due to the hardware
  rate). **Do not** read or wrap `mEncoderValue.mOnProcessValueChange`
  (host callback slot: reading back throws `DukValue is uninitialized` and aborts the script load
  mid-way — build 3), and the host-bound dummy value gives no per-detent feedback on the Plug-In
  page (build 4: bursts, overshoot). Do **not** skip the Plug-In page's dummy ("unassigned") value
  binding for that encoder — on Cubase 16 the previously active subpage's binding (Pan) then stays
  active and encoder 8 keeps panning channel 8 (build 2). Display: static `Scale` label only;
  `ChannelTextManager.setParameterValueDisplaySuppressed(context, true)` while the page is active
  (suppresses host dummy value popups; the lower strip row is the normal meter). `npm run verify`
  throws if the bundle reads a surface callback slot while loading (mock models the DukValue error).
  Cubase does not expose the scaling value or a host value for it (bug log P6) — no value is shown.
  `[ui-scale]` stage logs go to the Script Console *Log Messages* tab.
- **Bug fixes changed the emitted mapping counts on purpose:** the fader-touch `Mixer » Meters: Reset`
  bindings are gone (2 fewer `makeCommandBinding`). Don't "restore parity" against the baseline.

- **Plug-In page / insert-effect API rules (2026-12-19):** never call
  `insertEffectsViewer.accessSlotAtIndex()` (or `getRuntimeID` on such viewers) inside host
  callbacks — it wedges the MIDI Remote mapping (bug log P4; needs a real Cubase restart).
  `viewer.mAction.mNext/mReset.trigger(mapping)` and
  `mParameterBankZone.mAction.mNextBank/mResetBank.trigger(mapping)` work **only from timer
  callbacks** (`timerUtils`), not from value-binding `mOnValueChange` handlers.
  `mOnEncoderValueTitleChange` gives `(title1, title2)` — title1 = group/plugin title, title2 =
  parameter name (`ChannelTextManager` default name builder `(t1, t2) => t2`).
  `mParameterBankZone` has no page count/index; the pages are the plugin's Remote Control Editor
  pages (Frequency = 28). **Never call `setWrapAround(false)`** — on Cubase 16 it switches the bank zone from the RCE pages to the raw parameter list (Frequency: 44 pages of odd parameters; bug log P5); default = wrap at the ends.
  `mJogLeftValue/mJogRightValue.mOnProcessValueChange` never fires for values the `JogWheel`
  decorator sets via `setProcessValue` — use `JogWheel.addJogCallback(cb)`. The "Jog Wheel" sub
  page area has a binding-less `Jog Wheel Overridden` sub page (switched in while the Plug-In page
  is active; `jogWheelSubPages` exported from `src/mapping/control.ts`); wheel bank paging is
  gated by a `Plugin Wheel Paging` sub page area (`On` only while the page is active AND Scrub is
  enabled). Channel/bank buttons 46–49 cannot be lit by the script (hardware, bug log P3).

- **Jog wheel / TAB / LEDs (2026-12-19 session 2):** `JogWheel` now exposes raw event outputs (`mJogLeftValue/mJogRightValue` — page callbacks & Plug-In bank-paging action bindings) and command outputs (`mJogCommandLeftValue/mJogCommandRightValue` — Jog/Nudge/Zoom command bindings in `control.ts`); `src/mapping/jogWheelGate.ts` suppresses the command outputs while a multi-page view or the Plug-In page (`usesJogWheel`) is active. Multi-page wheel page scrolling is gated by SCRUB (`EncoderPageGroup.pageScrollEnabled`); Shift+activator = previous page; the old `Jog Wheel Overridden` subpage / `jogWheelSubPages` export was removed. `bindMouseValueControl` was deleted: SENDS is now the general TAB (`Show Next Tab` / Shift+Sends `Show Previous Tab`, rotating 16-variable pulse pool, LED permanently lit via lifecycle activation callback). XS encoder 8 TAB removed (Channel Settings window tabs are not command-accessible — bug log P7). Empty-channel Mute/Solo/Record/Select LEDs are cleared on unassign (`src/midi/index.ts` `trackTitle.mOnTitleChange`).

## Key files

- Authoring: `docs/authoring.md`, `src/surfaces/{types,kit,index}.ts`, `src/mapping/presets.ts`,
  `src/midi/bindings.ts`, `src/engine/{core,simple,index}.ts`, `src/entry.ts`, `tsup.config.ts`,
  `scripts/new-device.mjs`, `scripts/smoke-bundles.mjs`, `scripts/mock-midi-remote-api.mjs`,
  `scripts/verify-bundle.mjs`.
- MCU engine: `src/engine/mcu/{index,options}.ts` → devices (`src/devices/*`), MIDI (`src/midi/*`),
  mapping (`src/mapping/*`), `src/state.ts`.
- Pro X: `src/surfaces/icon_qcon-pro-x/definition.ts` (the built one) and
  `src/surfaces/icon_qcon-pro-x/options.ts` (shared detection + options).
- Spec/logs: `docs/prox-functionality-checklist.md`, `docs/prox-bug-log.md`,
  `docs/api-1.3-opportunities.md`.
- Baseline for A/B: `..\_baseline\prox-pre-migration.js`.


## Docs map

| File | What it is |
| --- | --- |
| `HANDOFF.md` | this file - status, next step, build/test, gotchas |
| `docs/session-log.md` | dated round notes, build hashes, archived HANDOFF sections |
| `docs/prox-bug-log.md` | issues (all closed or wontfix) + hardware validation table |
| `docs/prox-functionality-checklist.md` | acceptance spec + sign-off (checkbox = verified) |
| `docs/api-1.3-opportunities.md` | API 1.3 facts: delta, probe results, plug-in findings |
| `docs/led-blink-findings.md` | LED blink/dim research notes |
| `docs/authoring.md` | authoring guide for custom surfaces (toolkit) |
| `readme.md` | user-facing: features, drawbacks, troubleshooting, roadmap |

## API 1.3 policy (decided with the user)

- **Compile against API 1.3, do not feature-guard.** Target is Cubase / Nuendo **16+**; documented in
  `docs/authoring.md` and `docs/api-1.3-opportunities.md`. 1.3 is purely additive over 1.2
  (192 insertions, 0 deletions in the `.d.ts`).
- In use: `DetectionSpec.platform` → `applyPlatformFilter()` in `src/engine/core.ts` (per detection
  unit — one unit covers main + all extenders). The Pro X sets none.
- Carried but unused: `enhanceMapping` and `configureEncoderMappings` hooks (no definition uses them
  yet). `maximumMeterValue` is now read by the meter clamp (bug-log C4, fixed).

## Architecture intent (decisions locked with the user)

- **One capability-driven engine** eventually (simple and MCU differ only by which blocks a definition
  declares). Two engines exist today, unified at the entry via `runSurface`.
- **Refactor-migrate, not clean-room rewrite:** the original (wonky) Pro X code is the spec.
- **No asymmetry:** options live in the definition; the "edit the built .js" workflow is gone.
- **v2 next to the old version** during validation; the original is retired afterwards (done
  2026-12-14: device renamed back to `iCON QCon Pro X`, original script removed).
- **Repo scope (decided 2026-12-27):** this repo stays the single home — the QCon Pro X (MCU) surface
  **plus** the generic surface scaffold (`src/surfaces/*` definitions discovered by `tsup.config.ts`,
  `simple` engine, `kit.ts`, `presets.ts`, `npm run new:device`, `docs/authoring.md`). A monorepo
  split or a fresh "multi-controller toolkit" project was considered and rejected for now: the
  reusable core is only ~10 % of the code (kit/types/simple engine/scripts), the MCU engine +
  encoder pages (~6.7k lines) don't transfer to non-MCU hardware, and the build/export harness
  already exists here. Revisit only when 3+ surfaces are actively developed. README widened to
  match (scope section + title). Non-MCU controllers with their own script (CC121) stay standalone —
  note the CC121 script (`D:\_THE LAB\Steinberg_CC121.js` + the Cubase Driver Scripts copy) is **not**
  under version control anywhere yet.
