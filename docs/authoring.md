# Authoring MIDI Remote surfaces

This project builds one Cubase MIDI Remote **script per surface**. Each script is defined by a
single file under `src/surfaces/<slug>/definition.ts`. The build auto-discovers every definition,
compiles it, and (if configured) exports it straight into Cubase's `Driver Scripts` folder.

> **API target: MIDI Remote API 1.3 (Cubase / Nuendo 16 and newer).** The type definitions are
> vendored in `./.api/v1` (gitignored) and must be copied from
> `C:\Program Files\Steinberg\Cubase 16\midiremote_factory_scripts\.api\v1\`.
> `tsconfig.json` maps the module name onto the `.d.ts` file directly. Calls that only exist in 1.3
> (e.g. `DetectionSpec.platform`) are **not** wrapped, so a build using them does not run on
> Cubase 13/14. See `docs/api-1.3-opportunities.md`.

## Quick start

1. Create a definition (scaffold):
   ```
   npm run new:device -- "Acme" "Knobby 4"
   ```
   This writes `src/surfaces/acme_knobby-4/definition.ts` from a template.
2. Edit the definition (describe controls + host mapping).
3. Build + export:
   ```
   npm run build          # build every surface
   npm run dev            # rebuild on save (watch)
   ```
4. Check it offline (no hardware, no Cubase):
   ```
   npm run smoke
   ```
5. In Cubase: open the **MIDI Remote** panel → **Reload Scripts** to pick up changes. The script
   appears under its vendor/device name.

Build just one surface: `ONLY=acme_knobby-4 npm run build`
(PowerShell: `$env:ONLY="acme_knobby-4"; npm run build`).

## Verifying a surface offline

Two harnesses load a built bundle against a recording mock of the MIDI Remote API
(`scripts/mock-midi-remote-api.mjs`) — no hardware, no Cubase needed:

| command | what it checks |
| --- | --- |
| `npm run smoke` | **every** bundle in `./dist`: fails if a bundle throws while building its mapping, creates no device driver, sets up no port detection, or binds nothing; prints the identity, binding counts and detection expectations of each. Generic — use this for any new surface. |
| `npm run verify` | the Pro X-specific invariants (driver identity, S1/S2/S3/S6/C4). Pro X only. |

`node scripts/smoke-bundles.mjs <bundle.js> [...]` checks specific bundles. CI runs both after the
build.

## Pitfalls (API 1.3 facts learned the hard way)

- **Never read host callback slots back during script load** (`page.mOnActivate`,
  `surfaceValue.mOnProcessValueChange`, …) — Cubase throws `DukValue is uninitialized` and aborts
  the mapping. The mock models this: reads while loading throw.
- **Host actions belong in timer callbacks, not in value-change handlers.** Firing a host command
  synchronously inside a MIDI-input callback re-enters the script (command → host callback → MIDI
  out) and can leave the host unresponsive (bug log P12).
- **Command bindings cannot be triggered programmatically.** Pulse a custom value variable that is
  bound to the command instead: set `1`, reset to `0` later from a timer (~30–75 ms).
- **Pulse outputs back to 0.** A command/value output that stays at `1` makes the host see it as
  permanently pressed (P12).
- **Do not call `setWrapAround(false)` on parameter bank zones** — on Cubase 16 it falls back to
  the raw parameter list instead of the Remote Control Editor pages (P5).
- **Do not create/index insert-effect viewers inside host callbacks** (`accessSlotAtIndex`,
  `getRuntimeID`) — it wedges the mapping until Cubase restarts (P4).
- **`mOnProcessValueChange` does not fire for values set programmatically** with `setProcessValue`
  — use your own callback (see `JogWheel.addJogCallback`).
- **Sysex data bytes are 7-bit** — high-bit / inverted LCD characters are impossible (P10).

## Export path

Set `CUBASE_DRIVER_SCRIPTS_PATH` in `.env` to your Cubase folder that contains
`MIDI Remote/Driver Scripts` (see `.env.example`). Each script exports to:

```
<CUBASE_DRIVER_SCRIPTS_PATH>/Local/<vendor>/<device>/<vendor>_<device>.js
```

If it is unset, scripts are only written to `./dist` (no export).

## Definition anatomy

```ts
/** @vendor Acme @device Knobby 4 @type simple */
import { button, defineSurface, knob, range } from "/surfaces";
import { bindQuickControls, bindTransport } from "/mapping/presets";

export default defineSurface({
  meta: { vendor: "Acme", device: "Knobby 4" },
  detection: { input: "Knobby 4", output: "Knobby 4", match: "contains" },

  surface(surface) {
    return {
      knobs: range(4, (i) =>
        knob(surface, { x: i * 3, y: 2, size: 2, midi: { kind: "cc", number: 20 + i } })),
      buttons: {
        play: button(surface, { x: 0, y: 8, w: 2, h: 2, midi: { kind: "note", number: 40 } }),
        stop: button(surface, { x: 3, y: 8, w: 2, h: 2, midi: { kind: "note", number: 41 } }),
      },
    };
  },

  map({ page, elements }) {
    bindQuickControls(page, elements.knobs);
    bindTransport(page, { play: elements.buttons.play, stop: elements.buttons.stop });
  },
});
```

The **docblock** (`@vendor`, `@device`, `@type`) is read by the build to name the script and its
output folder. Add `@example true` to build a surface without exporting it to Cubase.

### `detection`

How Cubase matches your hardware's MIDI ports so the script is only active when the device is
present.

| field    | meaning                                                            |
| -------- | ------------------------------------------------------------------ |
| `input`  | expected input port name (or fragment)                            |
| `output` | expected output port name (defaults to `input`)                   |
| `match`  | `"contains"` (default) · `"equals"` · `"startsWith"` · `"endsWith"` |
| `platform` | optional API 1.3 platform filter: `"windows"` · `"macos"` · `"notWindows"` · `"notMacos"` |
| `alternatives` | optional list of further input-name fragments; each gets its own detection unit (the host ORs units) - for hardware that is plugged into different MIDI interfaces |
| `inputOnly` | optional: detect the input port only (API `detectSingleInput`, no output port) - for hardware without LED/display feedback |

### `surface(surface)` → controls

Create controls with the `kit` factories. Each returns an `AuthoredElement` (the element + its MIDI
binding); return any nested structure of them (objects/arrays are fine).

| factory                   | creates                   | typical `midi.kind` |
| ------------------------- | ------------------------- | ------------------- |
| `knob(surface, opts)`     | rotary (`MR_Knob`)        | `cc`                |
| `fader(surface, opts)`    | fader (`MR_Fader`)        | `pitchBend`/`cc`    |
| `button(surface, opts)`   | LED button                | `note`              |
| `lamp(surface, opts)`     | LED indicator             | `note` (out only)   |
| `jogWheel(surface, opts)` | jog wheel                 | `cc`                |

`opts` include layout `x, y` and optional `w, h, size`, plus a required `midi` descriptor.

### MIDI descriptors

```ts
{ kind: "cc",        number: 20, channel?: 0, mode?: "absolute" | "relativeSignedBit" | "relativeTwosComplement" | "relativeBinaryOffset", output?: boolean }
{ kind: "note",      number: 40, channel?: 0 }
{ kind: "pitchBend", channel?: 0, output?: boolean }
```

`output` defaults to `true` for absolute CC and pitch bend (so Cubase drives motors/LEDs back to the
hardware) and `false` for relative CC. Relative modes are for endless encoders.

> Limitation (Phase 1): plain knobs/faders bind through the SDK directly. MCU-style LED-ring
> encoders with device-specific ring protocols and touch-sensitive fader "touch write" are not yet
> parameterized in the simple engine.

### `map({ page, elements, ... })`

Bind controls to Cubase. Presets in `/mapping/presets` cover the common cases:

| preset | maps to |
| ------ | ------- |
| `bindQuickControls(page, knobs, startIndex?)` | selected track Quick Controls |
| `bindSelectedTrackVolume(page, el)` / `bindSelectedTrackPan` | selected track vol/pan |
| `bindSelectedTrackMute` / `bindSelectedTrackSolo` | selected track mute/solo |
| `bindMixerVolumeStrip(page, faders, startChannel?)` | consecutive MixConsole channels (returns the bank zone) |
| `bindTransport(page, { play, stop, record, rewind, forward, cycle })` | transport |
| `mapCommands(page, [[el, "Category", "Command"], ...])` | arbitrary Cubase commands |

For anything else, use the raw API directly in `map()`: `page.makeValueBinding(el.element.mSurfaceValue,
hostValue)`, `page.makeCommandBinding(...)`, `page.makeActionBinding(...)`, sub-pages, etc.

## Example surfaces

- `src/surfaces/knobby4/definition.ts` — 4 knobs → Quick Controls + Play/Stop.
- `src/surfaces/fader8/definition.ts` — 8 faders → first 8 MixConsole channels.

They are marked `@example true`, so they build (as a smoke test) but are **not** exported to Cubase.

The first real (exported) simple surface is `src/surfaces/doepfer_drehbank/definition.ts` — a
Doepfer Drehbank: 128 absolute knobs (16 × 8, CC 0–127, MIDI channel 1, no LEDs), input-only
detection with `alternatives`, and a placeholder master-bus mapping (Stereo Out volume/pan,
Control Room monitor level). Use it as the reference for a large knob-box surface.

## Project layout

```
src/surfaces/<slug>/definition.ts   one file per surface (authoring surface)
src/surfaces/{types,kit,index}.ts   the authoring vocabulary (simple surfaces)
src/mapping/presets.ts              host-mapping presets
src/midi/bindings.ts                generic MIDI binding engine
src/engine/simple.ts                the "simple" surface engine
src/engine/mcu/index.ts             the MCU engine (orchestration + enhanceMapping hook)
src/engine/mcu/options.ts           McuSurfaceOptions (formerly src/config.ts)
src/surfaces/icon_qcon-pro-x/       Pro X definition (device "iCON QCon Pro X") + shared options
src/engine/index.ts                 runSurface(): dispatches on the definition's `engine`
src/entry.ts                        the single bundle entry used for every surface
tsup.config.ts                      auto-discovers surfaces, builds + exports them
scripts/new-device.mjs              surface scaffolder (simple + mcu templates)
scripts/mock-midi-remote-api.mjs    recording mock API shared by both offline harnesses
scripts/verify-bundle.mjs           Pro X offline check: built bundle vs the mock API (invariants)
scripts/smoke-bundles.mjs           generic smoke check: every built bundle vs the mock API
```

## MCU surfaces (`@type mcu`)

Hardware that speaks the Mackie Control protocol (iCON QCon Pro X / Pro XS extenders) uses the MCU
engine instead of the simple one. Its definition carries values rather than callbacks:

```ts
/**
 * @vendor iCON
 * @device QCon Pro X
 * @type mcu
 */
import type { McuSurfaceDefinition } from "/engine/mcu";
import { proXDetection, proXOptions } from "/surfaces/icon_qcon-pro-x/options";

const definition: McuSurfaceDefinition = {
  meta: { vendor: "iCON", device: "QCon Pro X" },
  engine: "mcu",
  detection: proXDetection,   // { main: DetectionSpec, extender: (index) => DetectionSpec }
  options: proXOptions,       // devices, channelVisibility, resetPanOnEncoderPush, …
  // enhanceMapping({ page, devices, globalState, … }) — optional extra host mappings
};
export default definition;
```

`McuSurfaceOptions` (see `src/engine/mcu/options.ts`) replaces the old `src/config.ts` module and
the `CONFIGURATION` block that used to be prepended to the built script: every option is passed
through the engine explicitly, so a definition fully describes its surface.

The Pro X consists of `src/surfaces/icon_qcon-pro-x/definition.ts` (the buildable definition, device
identity `iCON QCon Pro X`) and `options.ts` (shared `detection` + `McuSurfaceOptions`). During the
migration the definition was built under the distinct device name `iCON QCon Pro X v2` so it could
sit next to the frozen pre-migration script in `Local/icon/qcon_pro_x/` (underscore). That script
has been removed and the definition now owns the original `iCON QCon Pro X` identity (exporting to
`Local/icon/qcon-pro-x/`). Never let two scripts declare the same device name.


## Checklist for a new surface

1. `npm run new:device -- "Vendor" "Device"` (default `simple`; add `mcu` as the third argument for
   Mackie-Control-compatible hardware).
2. Fill in `detection` — copy the exact port names from Cubase's Studio Setup (MIDI Port Setup).
3. `surface(surface)`: declare the controls with the `kit` factories and their MIDI bindings.
4. `map({ page, elements, ... })`: bind them with the presets or the raw API.
5. `npx tsc --noEmit` — the definition must type-check (API 1.3 types from `.api/v1`).
6. Build only that surface, without exporting into the real Cubase folder:
   `$env:ONLY="<vendor>_<device>"; $env:CUBASE_DRIVER_SCRIPTS_PATH="$env:TEMP\cubase_export_test"; npm run build`
7. `npm run smoke` — the new bundle must load cleanly and print its bindings.
8. Cubase: MIDI Remote panel → **Reload Scripts**; the script appears under its vendor/device name.
9. Keep the pitfalls above in mind — they are the difference between "loads" and "works on hardware".

## Roadmap / known limitations

- MCU-style LED-ring encoders and touch-sensitive "touch write" are only supported by the MCU
  engine, not yet the simple engine.
- `npm run new:device -- "Vendor" "Device" [simple|mcu]` scaffolds either engine. The MCU template is
  a starting point: adjust `detection`, `options.devices` and the Pro X-centric defaults
  (`maximumMeterValue`, `hasSecondaryScribbleStrips`) for your unit.
- Every bundle contains both engines (the entry dispatches at runtime), so an MCU script is slightly
  larger than it strictly needs to be.
- API 1.3 in use: detection platform filter, `canPerform()` availability report, DirectAccess filters/probes.
  Facts and probe results: `docs/api-1.3-opportunities.md`; open roadmap: `HANDOFF.md` ->
  `NEXT STEP (immediate)`.

