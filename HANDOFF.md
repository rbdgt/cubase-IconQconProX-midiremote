# HANDOFF — read this first to resume

Single source of truth for picking this project up in a fresh context. Last updated: Phase 2 slice
of the "unified engine" migration.

## TL;DR status

- **Working Pro X script is preserved.** Its runtime is unchanged; it now just calls a thin engine
  function (`runMcuSurface`) from `src/index.ts`.
- **Surface factory** (author many devices from `src/surfaces/<slug>/definition.ts`) is built and
  working for *simple* surfaces (knobs/faders/buttons/lamps/jog + presets).
- **Unified MCU engine** is only **partially** migrated (Phase 2 slice): orchestration moved into
  `src/engine/mcu.ts`, and a Pro X **definition scaffold** exists. Config is still global
  (`src/config.ts`), the `CONFIGURATION` prepend is still used, and Pro X still builds via its
  bespoke `proxConfig` (not yet through the generic entry). **Remaining work is listed below.**
- **Everything builds green:** `npm run tsc` = 0 errors; `npm run build` = EXIT 0; Pro X bundle
  still contains the prepended `CONFIGURATION`, `makeMixerBankZone`, `makeDetectionUnit`.

## Branch map (all pushed to origin)

- `master` — untouched (`c4fc74d`). The known-good baseline.
- `fix/restore-device-configs` — restored `src/device-configs` type module + clean `tsc`.
- `feat/surface-factory` — generic simple-surface engine + multi-device build/export + docs +
  examples + scaffolder. (Phase 1+2 of the surface-factory plan.)
- **`feat/unify-engine`** — branched from `feat/surface-factory`. **Current work.** Contains:
  - `docs/prox-functionality-checklist.md` — migration acceptance spec.
  - `docs/prox-bug-log.md` — bug/limitation/suspect log.
  - `src/engine/core.ts` — shared runtime (driver/ports/detection/page/state/timers/lifecycle).
  - `src/engine/mcu.ts` — `runMcuSurface(api, definition)` (Pro X orchestration moved here).
  - `src/surfaces/icon_qcon-pro-x/definition.ts` — Pro X definition scaffold (`@type mcu`).
  - `src/index.ts` — now thin: builds Pro X via `runMcuSurface`.

## What is DEFINITELY working (validated by real runs)

- `npx tsc` → 0 errors.
- `npx tsup` (full build) → EXIT 0. Produces:
  - Pro X: `dist/icon/qcon-pro-x/icon_qcon_pro_x.js` (prepended config, full pipeline).
  - Examples: `dist/cline-examples/{knobby-4,fader-8}/…` (built, export-as-example skipped).
- Export to Cubase works (validated to a **temp** root: `…/Local/<vendor>/<device>/<vendor>_<device>.js`).
- Scaffolder `npm run new:device -- "Vendor" "Device"` produces a type-clean definition.
- `ONLY=<vendor>_<device>` builds a single simple surface.

## Architecture intent (decisions locked with the user)

- **One capability-driven engine** eventually (no per-device `type` special-casing in the build;
  simple and Pro X differ only by which capability blocks a definition declares). *Not fully built
  yet* — currently two code paths exist (simple engine + `runMcuSurface`), unified at the entry level.
- **Refactor-migrate, not clean-room rewrite.** Use the existing (wonky) Pro X code as the spec;
  move its logic into engine capability modules; don't reinvent hardware detail.
- **Drop the `CONFIGURATION` prepend; config goes into the definition** (no asymmetry). The
  "edit the built .js" workflow is intentionally given up.
- **No hardware right now.** Validate statically (`tsc` + build) and defer behavioral verification
  to a hardware session using the checklist.

## Environment setup (fresh machine / fresh context)

1. `npm ci` (runs `patch-package`).
2. **Type defs for `tsc`/IntelliSense:** copy the Cubase SDK into the repo (gitignored `./.api`):
   ```
   <repo>/.api/v1/{midiremote_api_v1.d.ts, midiremote_api_v1.js, package.json}
   ```
   Source on this machine: `C:\Program Files\Steinberg\Cubase 14\midiremote_factory_scripts\.api\v1\`.
   (`tsconfig.json` maps `midiremote_api_v1` → `./.api/v1`. Without this, `tsc` fails.)
3. **Export path:** create `.env` (gitignored) with:
   ```
   CUBASE_DRIVER_SCRIPTS_PATH=<your Cubase "MIDI Remote/Driver Scripts" folder>
   ```
   This machine (Documents is OneDrive-redirected):
   `C:\Users\robin\OneDrive\Documents\Steinberg\Cubase\MIDI Remote\Driver Scripts`
   There is **no `Local/` folder** there yet (only factory `Public/`), so building here will create
   `Local/icon/qcon-pro-x/…` and will **not** overwrite the Pro X you test on the DAW machine.

## How to build / test

- Type-check: `npm run tsc` (expect 0 errors).
- Build all: `npm run build`. Build one simple surface: `$env:ONLY="<vendor>_<device>"; npm run build`.
- Watch: `npm run dev`. Reload in Cubase: MIDI Remote panel → **Reload Scripts**.
- **Safe export during dev:** `npm run build` writes to the `.env` path. To test without touching
  the live folder, override for that shell:
  `$env:CUBASE_DRIVER_SCRIPTS_PATH="$env:TEMP\cubase_export_test"; npm run build`
  (dotenv does not override an already-set env var.)

## REMAINING WORK (the actual Phase 2 remainder)

Goal: make Pro X a first-class `@type mcu` definition built through `src/entry.ts` → `runSurface`,
with **no** `proxConfig`, **no** prepend, **no** `src/config.ts`.

1. **Extend `McuSurfaceDefinition`** (`src/engine/mcu.ts` / `src/surfaces/types.ts`) to carry the
   Pro X options currently in `src/config.ts`: `devices`, `channelVisibility`,
   `mapMainFaderToControlRoom`, `resetPanOnEncoderPush`, `flipDisplayRowsByDefault`,
   `disableJogWheelZoom`, `mapChannelButtonsToParameterPageNavigation`, `enableAutoSelect`,
   `hasSecondaryScribbleStrips`, `maximumMeterValue`, plus `detection` (main + XS extenders).
2. **Thread those through the pipeline instead of the global `/config`.** Files that read
   `config`/`deviceConfig` today (pass the definition/options down):
   `src/devices/index.ts` (devices list + inline port detection in `createDevices`),
   `src/mapping/index.ts`, `src/mapping/control.ts`, `src/mapping/encoders/index.ts` +
   `page-configs.ts` + `EncoderPage.ts`/`EncoderPageGroup.ts`,
   `src/midi/index.ts`, `src/midi/managers/lcd/{LcdManager,ChannelTextManager}.ts`,
   `src/state.ts` (initial flip value).
   Tip: introduce a single `McuOptions` object passed from the definition; replace `import { config }`.
3. **Split `src/engine/mcu.ts` into capability modules** (this is the "capability engine"):
   `engine/mcu/channels.ts` (from `devices/*` + `midi/index.ts` channel bindings + lcd),
   `engine/mcu/controlSection.ts` (from `mapping/control.ts` + control-section MIDI bindings),
   `engine/mcu/display.ts` (segment display + master text), `engine/mcu/encoders.ts`
   (from `mapping/encoders/*`). Move — don't rewrite — the existing logic.
4. **Make Pro X a generic build:** change `tsup.config.ts` so `@type mcu` surfaces build from
   `src/entry.ts` (like simple ones) via `runSurface` → dispatch to `runMcuSurface`. Remove
   `proxConfig`, the `@prepend`/`cubaseScriptConfig` logic, and `src/config.ts` (fold into the
   definition). Ensure the emitted script no longer expects a prepended `CONFIGURATION`.
5. **Regenerate the Pro X definition**: keep it under `src/surfaces/icon_qcon-pro-x/definition.ts`,
   `@type mcu`, carrying meta + detection + options + any `enhanceMapping` hooks
   (e.g. the "MASTER" text and the F-layer custom elements currently in `MainDevice`).
6. **Validate:** `tsc` 0 errors; build; keep a copy of the current (pre-migration) Pro X bundle
   from `master` for **A/B on hardware**.
7. **Hardware session:** walk `docs/prox-functionality-checklist.md`; log divergences/new bugs in
   `docs/prox-bug-log.md`; fix on the new base; then cut over.

## Gotchas / notes

- **PowerShell `**` is not recursive.** Use `Get-ChildItem -Recurse -Filter *.ts` for greps.
- **esbuild 0.19.5 rejects `const`→ES5** when invoked directly; `tsup` works fine with
  `target: "es5"` — always build via `npm run build`/`npx tsup`, not raw `esbuild --target=es5`.
- `MR_CustomValueVariable`/`MR_Value` don't exist — the SDK type is `MR_SurfaceCustomValueVariable`.
- The simple engine uses plain knobs/faders (no MCU LED-ring/touch-write). Fine for simple devices.
- `.env`, `.api/`, `dist/`, `node_modules/` are gitignored — recreate `.env`/`.api` on a new machine.
- **Dead config options found:** `hasIndividualScribbleStrips`, `getSupplementaryShiftButtons`,
  `getMouseValueModeButton`, `shallMouseValueModeMapAllEncoders` (declared, unused) — see bug log C1/C2.
- **Suspect areas** (see bug log S1–S6): overlapping channel-button bindings, fader-touch →
  "Meters: Reset", master VU L/R same source, main-channel resolution.

## Key files

- Authoring: `docs/authoring.md`, `src/surfaces/{types,kit,index}.ts`, `src/mapping/presets.ts`,
  `src/midi/bindings.ts`, `src/engine/{core,simple,index}.ts`, `src/entry.ts`, `tsup.config.ts`.
- Pro X: `src/index.ts` (thin) → `src/engine/mcu.ts` → `src/surfaces/icon_qcon-pro-x/definition.ts`;
  runtime modules `src/devices/*`, `src/midi/*`, `src/mapping/*`, `src/state.ts`, `src/config.ts`.
- Spec/log: `docs/prox-functionality-checklist.md`, `docs/prox-bug-log.md`.

## Suggested first command when resuming

```
git checkout feat/unify-engine && git pull
npm ci
npm run tsc          # must be 0
npm run build        # must be EXIT 0 (use temp CUBASE_DRIVER_SCRIPTS_PATH to avoid live export)
```
Then start at **REMAINING WORK step 1** above.

