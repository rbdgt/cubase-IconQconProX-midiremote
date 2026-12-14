# HANDOFF — read this first to resume

Single source of truth for picking this project up in a fresh context.

**Status: the "unified engine" migration is complete and hardware-validated; the bug-fix build
`6DD0EE03…2C9B` (S2–S5, C4) was confirmed good on the main unit on 2026-12-14. Open issue: the QCon
Pro XS extender's controls do not work (feedback works) — bug log S7, under investigation.** The
Pro X runs as a definition on the MCU engine, built by one generic build path. Migration parity was
verified on Cubase 16 on 2026-12-09.

## TL;DR status

- **Green:** `npm run tsc` = 0 errors (against API **1.3**) and `npm run build` = EXIT 0.
- **The global config is gone.** `src/config.ts`, the `CONFIGURATION` prepend and its
  `@ts-expect-error` workaround are deleted. All options live in the surface definition
  (`McuSurfaceOptions`) and are threaded through the engine explicitly.
- **One generic build path.** Every `src/surfaces/<slug>/definition.ts` compiles through
  `src/entry.ts`; `runSurface` dispatches on the definition's `engine` (`"mcu"` → MCU engine,
  otherwise simple). `proxConfig`, `src/index.ts` and the prepend logic are gone.
- **Behaviour preserved.** The emitted bundle's mapping structure is identical to the pre-migration
  build: `makeValueBinding` 28, `makeCommandBinding` 42, `makeActionBinding` 21, `makeSubPage` 19,
  `makeHostValueVariable` 8 — and no `CONFIGURATION` variable.
- **Bug-fix build (2026-12-14, `6DD0EE03…2C9B`):** S2 fixed (fader touch → `Meters: Reset`
  removed), S3 fixed (true-stereo main VU via `getVUChannelMeterByChannelIndex(0/1)`), C4 fixed
  (`maximumMeterValue` wired into the meter clamp); S1/S6 triaged as by-design / not a defect.
  Counts are now 28 / **40** / 21 / 19 / 8. **Hardware-validation 2026-12-14 (main unit): S2–S5
  and C4 confirmed good.** Open: extender input — bug log **S7**.
- **Deployed:** `Local/icon/qcon-pro-x-v2/` (device `iCON QCon Pro X v2`, build `6DD0EE03…2C9B`) is
  the only icon script installed. On 2026-12-14 the user cleared `Local/icon/` (intentional, for a
  clean re-detect) and the v2 user-settings file (`…\MIDI Remote\User Settings\icon_qcon-pro-x-v2_*`).
  The original `Local/icon/qcon_pro_x/` is gone too; a byte-identical copy is
  `..\_baseline\prox-pre-migration.js` (`1DBE08E6…B9CC`). `blockeddrivers.json` no longer lists it.
- **Hardware-validated 2026-12-09 (Cubase 16):** v2 == original in behaviour. Sign-off in
  `docs/prox-functionality-checklist.md` §16 and `docs/prox-bug-log.md`.

## Branch map (pushed to origin)

- `main` / `master` — untouched baseline (`c4fc74d`).
- `fix/restore-device-configs`, `feat/surface-factory` — earlier phases (surface factory).
- **`feat/unify-engine`** — this migration. Key files:
  - `docs/prox-functionality-checklist.md` — acceptance spec + recorded sign-off.
  - `docs/prox-bug-log.md` — bug/limitation/suspect log (C1–C3 fixed, C4/C5 added, hardware
    validation table).
  - `docs/api-1.3-opportunities.md` — verified 1.3 delta + deferred features.
  - `src/engine/core.ts` — shared runtime (driver/ports/detection/platform filter/page/state/timers).
  - `src/engine/index.ts` — `runSurface()` + `SurfaceDefinition` union (engine dispatch).
  - `src/engine/mcu/index.ts` — `runMcuSurface(api, definition)`.
  - `src/engine/mcu/options.ts` — `McuSurfaceOptions`, `ChannelVisibility`, `defaultMcuOptions`.
  - `src/surfaces/icon_qcon-pro-x/options.ts` — shared Pro X detection + options.
  - `src/surfaces/icon_qcon-pro-x-v2/definition.ts` — the only buildable Pro X definition.

## What is DEFINITELY working (validated)

- `npx tsc --noEmit` → 0 errors, no output.
- `npm run build` → EXIT 0; builds every discovered definition through `src/entry.ts`
  (`dist/icon/qcon-pro-x-v2/icon_qcon-pro-x-v2.js` + two `cline-examples` bundles, not exported).
- Export: `[export] iCON QCon Pro X v2 -> …\Local\icon\qcon-pro-x-v2\icon_qcon-pro-x-v2.js`.
- `node --check` parses the emitted ES5 bundle.
- `ONLY=<vendor>_<device>` / `ONLY=<device-folder>` selects one surface, MCU included
  (`ONLY=qcon-pro-x-v2`).
- Binding-count parity against `..\_baseline\prox-pre-migration.js` (see TL;DR).
- `npm run verify` (after `npm run build`) — offline harness (`scripts/verify-bundle.mjs`): loads the
  Pro X bundle against a mock `midiremote_api_v1` and asserts 26 invariants (driver/detection, S1–S3,
  S6, C4 meter bytes). The pre-migration baseline fails 10 of them — negative control.
- Scaffolder: `npm run new:device -- "Acme" "MCU Test" mcu` produces a type-clean MCU definition.
- On hardware (Cubase 16): identical behaviour to the original script.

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
   the original script still installed at `Local\icon\qcon_pro_x\`.

## How to build / test

- Type-check: `npm run tsc` (expect 0 errors, no output).
- Build all: `npm run build`. Build one surface: `$env:ONLY="qcon-pro-x-v2"; npm run build`
  (works for simple and `mcu` surfaces; accepts `<vendor>_<device>` or the device folder).
- Watch: `npm run dev`. Reload in Cubase: MIDI Remote panel → **Reload Scripts**.
- **Deploy:** builds only export when the path is set:
  `$env:CUBASE_DRIVER_SCRIPTS_PATH="C:\Users\robin\Documents\Steinberg\Cubase\MIDI Remote\Driver Scripts"; npm run build`
- **Safe during dev:** `$env:CUBASE_DRIVER_SCRIPTS_PATH="$env:TEMP\cubase_export_test"; npm run build`
  (dotenv does not override an already-set env var).
- **Regression invariant (no hardware needed):** count `makeValueBinding` / `makeCommandBinding` /
  `makeActionBinding` / `makeSubPage` / `makeHostValueVariable` in
  `dist\icon\qcon-pro-x-v2\icon_qcon-pro-x-v2.js` and compare with
  `..\_baseline\prox-pre-migration.js`: migration parity was 28 / 42 / 21 / 19 / 8. After the S2 fix
  the expected counts are 28 / **40** / 21 / 19 / 8 (the two removed `makeCommandBinding` call sites
  are the fader-touch `Meters: Reset` bindings).
- **Offline verification (no hardware):** `npm run build` then `npm run verify` runs
  `scripts/verify-bundle.mjs`. It loads `dist\icon\qcon-pro-x-v2\icon_qcon-pro-x-v2.js` in a Node `vm`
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
- **CI (`.github/workflows/build.yml`):** on push/PR runs `npm ci`, `npm run build` and
  `npm run verify --if-present`, then uploads `dist/` as the `dist` artifact (Node 20,
  windows-latest, actions checkout/setup-node/upload-artifact v7). `npm run tsc` is not in CI (it
  needs the gitignored `.api/v1` SDK types). The workflow is committed on `main` too: GitHub only
  registers runnable workflows from a valid default-branch copy, and `--if-present` keeps it green
  on `main`'s old code until the migration merges.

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
- **v2 next to the old version** during validation; the original is retired only afterwards.

## What the migration changed

- `src/engine/mcu.ts` → `src/engine/mcu/index.ts`; new `src/engine/mcu/options.ts`.
- `src/config.ts` **deleted**; `proxConfig` and the `CONFIGURATION` prepend removed from
  `tsup.config.ts`; `prepend-file` devDependency removed.
- `McuSurfaceOptions` threaded through `src/state.ts` (`createGlobalState(flipDisplayRowsByDefault)`),
  `src/devices/{index,Device,MainDevice,ExtenderDevice}.ts`, `src/midi/index.ts`,
  `src/midi/managers/lcd/{LcdManager,ChannelTextManager}.ts`, `src/mapping/index.ts`,
  `src/mapping/control.ts`,
  `src/mapping/encoders/{index,EncoderMapper,EncoderPage,EncoderPageGroup,page-configs}.ts`.
- `page-configs.pan` became a **factory** `pan(resetPanOnEncoderPush)` (it used to read the global
  config at module scope — bug log C5).
- `src/surfaces/types.ts`: added `DetectionPlatform` + `DetectionSpec.platform` and the optional
  `engine?: "simple"` discriminator; `src/engine/core.ts` gained `applyPlatformFilter()` /
  `applyPortPairDetection()`.
- `src/engine/index.ts` dispatches per `engine`; `tsup.config.ts` builds all definitions generically.
- **Deleted** `src/index.ts` (legacy entry) and `src/surfaces/icon_qcon-pro-x/definition.ts` (it
  would have produced a second script for the same device name); `options.ts` remains there.
- Dead config dropped: `hasIndividualScribbleStrips`, `getMouseValueModeButton`,
  `getSupplementaryShiftButtons`, `shallMouseValueModeMapAllEncoders` (bug log C1/C2).
- `scripts/new-device.mjs` gained an `mcu` template; `@swc/core` is now a declared devDependency
  (pinned `1.3.26`) because the ES5 target requires it.

## REMAINING WORK

The migration is done and validated. What's left:

1. **Investigate the extender input issue (bug log S7)** — found on hardware 2026-12-14: with the
   Pro X + Pro XS the extender gets full feedback (faders, displays, LEDs) but its controls do
   nothing. S2–S5/C4 are confirmed good on the main unit (done). Next steps for S7: restart Cubase
   (v2 re-deployed clean), re-detect/re-add `iCON QCon Pro X v2`, check the port assignment for
   `Input 1 - Extender` + XS1 input MIDI activity, check Studio Setup → Remote Devices for a
   leftover `Mackie HUI`/`Mackie Control` on `iCON QCON Pro XS1 V2.08`, then A/B the original script
   (restore from `..\_baseline\prox-pre-migration.js`). If still broken: try one detection unit per
   device (instead of one unit with two port pairs) and/or swapped port order.
2. **Cut over when convenient:** rename the device from `iCON QCon Pro X v2` to `iCON QCon Pro X`
   (change `meta.device` in `src/surfaces/icon_qcon-pro-x-v2/definition.ts`, rebuild, re-point the
   Cubase device). The original script is already removed from `Local/icon/` (2026-12-14).
3. **Deferred features:** `docs/api-1.3-opportunities.md` (`canPerform()` for the `[API]`-limited
   buttons, DirectAccess value conversion for numeric readouts, `mPluginManager`).

## Gotchas / notes

- **PowerShell `**` is not recursive.** Use `Get-ChildItem -Recurse -Filter *.ts` for greps.
- **`@swc/core` is required for the ES5 target** and is now declared (exact `1.3.26`, the version the
  committed lock always resolved). Without it, `npm run build` fails with
  `@swc/core is required for es5 target`.
- **Bundle hashes are toolchain-sensitive.** The validated artifact on disk (`D2A4EE2E…0A4C`) was
  built while an undeclared, newer `@swc/core` happened to be installed; a rebuild with the pinned
  1.3.26 (`88F158B4…A8E6`) differs *only* in SWC helper identifiers (`_array_like_to_array` →
  `_arrayLikeToArray`, …) — check with
  `git diff --no-index <live.js> dist/icon/qcon-pro-x-v2/icon_qcon-pro-x-v2.js`. Use the binding
  counts (migration parity 28/42/21/19/8; current 28/**40**/21/19/8 after the S2 fix), not the hash,
  as the regression invariant.
- **esbuild 0.19.5 rejects `const`→ES5** when invoked directly; `tsup` works fine with
  `target: "es5"` — always build via `npm run build`/`npx tsup`.
- `MR_CustomValueVariable`/`MR_Value` don't exist — the SDK type is `MR_SurfaceCustomValueVariable`.
- **Export folder names differ between builds:** this repo exports `Local/icon/qcon-pro-x-v2/`
  (slugified), while the original script lives in `Local/icon/qcon_pro_x/` (underscore). Never let
  two scripts declare the *same* device name.
- `detectionUnit.mPlatformFilter` is a **property** (not a method) and belongs to the detection
  *unit*, not the port pair.
- `.env`, `.api/`, `dist/`, `node_modules/` are gitignored — recreate `.env`/`.api` on a new machine.
- **Open issue:** bug log S7 — extender (QCon Pro XS) input does not work (feedback does). S1/S6 are
  by design; S2–S5/C4 are fixed in `6DD0EE03…2C9B` and confirmed on hardware (main unit, 2026-12-14).
- **Reset for the S7 investigation:** `Driver Scripts\Local\icon\` holds only the freshly deployed v2;
  the qcon `*_globalmappings.json` user-settings files were deleted (2026-12-14, intentional);
  Cubase 16 needs a restart and a fresh re-detect/re-add of the v2 surface.
- **Bug fixes changed the emitted mapping counts on purpose:** the fader-touch `Mixer » Meters: Reset`
  bindings are gone (2 fewer `makeCommandBinding`). Don't "restore parity" against the baseline.

## Key files

- Authoring: `docs/authoring.md`, `src/surfaces/{types,kit,index}.ts`, `src/mapping/presets.ts`,
  `src/midi/bindings.ts`, `src/engine/{core,simple,index}.ts`, `src/entry.ts`, `tsup.config.ts`,
  `scripts/new-device.mjs`.
- MCU engine: `src/engine/mcu/{index,options}.ts` → devices (`src/devices/*`), MIDI (`src/midi/*`),
  mapping (`src/mapping/*`), `src/state.ts`.
- Pro X: `src/surfaces/icon_qcon-pro-x/options.ts` (shared) and
  `src/surfaces/icon_qcon-pro-x-v2/definition.ts` (the built one).
- Spec/logs: `docs/prox-functionality-checklist.md`, `docs/prox-bug-log.md`,
  `docs/api-1.3-opportunities.md`.
- Baseline for A/B: `..\_baseline\prox-pre-migration.js`.

## Suggested first command when resuming

```
git checkout feat/unify-engine && git pull
npm ci
# re-create .api/v1 from Cubase 16 if missing (see Environment setup)
npm run tsc          # must be 0, no output
$env:CUBASE_DRIVER_SCRIPTS_PATH="$env:TEMP\cubase_export_test"; npm run build   # must be EXIT 0
```
Then start at **REMAINING WORK step 1** (fixing the pre-existing bugs).
