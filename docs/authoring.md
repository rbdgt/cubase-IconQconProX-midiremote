# Authoring MIDI Remote surfaces

This project builds one Cubase MIDI Remote **script per surface**. Each script is defined by a
single file under `src/surfaces/<slug>/definition.ts`. The build auto-discovers every definition,
compiles it, and (if configured) exports it straight into Cubase's `Driver Scripts` folder.

## Quick start

1. Create a definition (scaffold):
   ```
   npm run new:device -- "Acme" "Knobby 4"
   ```
   This writes `src/surfaces/acme_knobby4/definition.ts` from a template.
2. Edit the definition (describe controls + host mapping).
3. Build + export:
   ```
   npm run build          # build every surface
   npm run dev            # rebuild on save (watch)
   ```
4. In Cubase: open the **MIDI Remote** panel → **Reload Scripts** to pick up changes. The script
   appears under its vendor/device name.

Build just one surface: `ONLY=acme_knobby4 npm run build`
(PowerShell: `$env:ONLY="acme_knobby4"; npm run build`).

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

## Project layout

```
src/surfaces/<slug>/definition.ts   one file per surface (authoring surface)
src/surfaces/{types,kit,index}.ts   the authoring vocabulary
src/mapping/presets.ts              host-mapping presets
src/midi/bindings.ts                generic MIDI binding engine
src/engine/simple.ts                the "simple" surface engine
src/entry.ts                        generic bundle entry (every simple surface)
src/index.ts                        existing full MCU Pro X script (separate legacy entry)
tsup.config.ts                      auto-discovers surfaces, builds + exports them
scripts/new-device.mjs              surface scaffolder
```

## Roadmap / known limitations

- MCU-style LED-ring encoders and touch-sensitive "touch write" are only supported by the Pro X
  (MCU) engine, not yet the simple engine.
- Pro X still builds from `src/index.ts` (its own entry). Migrating it to a first-class `@type mcu`
  definition behind the generic entry is planned.

