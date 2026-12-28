# LED dimming / blinking findings (Pro X, Cubase 16)

Investigated 2026-12-18. Question: can a button LED be lit "at half power" until pressed/toggled?
**Answer: no — not on this hardware/API combination.** Below is everything measured, plus a recipe
for plain blinking (useful as an "inactive / armed" indicator if needed later).

Reference implementations:

- **`main`** — production blinking: `LedButton.setBlinkWhenOn(true)` + `src/midi/ledBlink.ts`
  (`startLedBlinkTicker(page, timerUtils)` called from `makeHostMapping`), used for the transport
  **Record** button (`src/mapping/control.ts`) and the per-channel **record-enable** buttons
  (`src/mapping/index.ts`). Blinking is gated by `setLedBlinkGate(...)` — the mapping opens it while
  **recording is actually happening**: `mTransport.mValue.mStart` (transport running) **and**
  `mTransport.mValue.mRecord` (record engaged), from their `mOnProcessValueChange` callbacks; when
  the gate closes the ticker restores the solid LEDs (`LedButton.applyBlinkSolid`).
  - Robustness (learned on hardware): the XS occasionally ignored a single LED message for its
    strip-8 record LED (extender note 7) when 3+ LEDs blinked at once, although the script sent it
    in lockstep (verified by logging; so a delivery/device issue, not a logic issue). Mitigations:
    each phase write is sent twice back-to-back (`LedButton.applyBlinkPhase`), the send order is
    rotated per call, and the engine's `timerUtils` idle tick (~11 Hz, `driver.mOnIdle`) re-sends
    the current phase without toggling (~9.1 Hz toggling stays on `page.mOnIdle`).
  - Current behaviour (2026-12-20): only the recording blink remains (gate on `mStart && mRecord`)
    and it is **tempo-synced** — one full 50 % blink per project-tempo beat (BPM from
    `host.mTransport.mTimeDisplay.mOnChangeTempoBPM`, default 120 until the host reports it). The
    F8 "LED all on" night mode (which also made Read/Write and the transport-state buttons blink)
    was removed. **2026-12-28: tempo sync removed** — the blink is a fixed 500 ms cycle now
    (250 ms on / 250 ms off, `BLINK_PERIOD_MS` in `src/midi/ledBlink.ts`); the phase is sampled
    from the wall clock on every tick (`Math.floor(performance.now() / 250) % 2`), the
    `mOnChangeTempoBPM` host callback is gone. The old stateful phase (dt × BPM) had also made the
    rate follow the project tempo (60 BPM → 1 Hz, 180 BPM → 3 Hz), which read as inconsistent.
  - **Encoder-view buttons (2026-12-28):** `LedButton.setBlinkAlways(true)` — a second,
    gate-independent blink mode. All six encoder-view buttons (assign buttons: Track, Send, Pan,
    Plug-In, EQ, Instrument) are **lit by default** (set in an activation callback in
    `makeHostMapping`, after the activation LED reset). The active view's button **blinks**:
    `EncoderPageGroup.onActivated` sets `setBlinkAlways(true)` on its activator button,
    `onDeactivated` clears it and re-sends a solid LED (`setLedValue(1)`). The blink ticker in
    `/midi/ledBlink` no longer short-circuits on the recording gate — the gate is passed into
    `LedButton.applyBlinkPhase(context, phaseOn, recordingGateActive)` and each button decides
    (`setBlinkAlways` ignores the gate, `setBlinkWhenOn` still requires it). Blink rate: the fixed
    500 ms cycle. **Bug fixed 2026-12-28:** `applyBlinkPhase` only checked `logicalOn`, which the
    physical press/release echo resets to 0 (`onSurfaceValueChange`) — pressing the selected view
    button stopped its blink (LED stuck solid). "On" is now `logicalOn || ledValue` (the sticky
    `setLedValue` override), so the blink survives presses.
- `probe/led-dim` (`80b3438`..`8c7e97f`, local only) — note-on velocity ladder probe
  (`src/engine/mcu/led-dim-probe.ts`).
- `probe/led-blink` (`a9260fc`..`da15c33`, local only) — blink prototypes (blink-when-off variant for
  the encoder-assign row: `applyBlinkPhase` / `setBlinkEnabled` / `setBlinkEnabled` hook in
  `EncoderPageGroup`, temp `page` param in `bindDevicesToMidi`).

## 1. Hardware: note-on velocity is binary

Sent raw note-ons with velocities **127, 96, 72, 64, 48, 32, 16, 1** to notes 40-47 (encoder-assign
buttons: Track, Send, Pan, Plug-In, EQ, Instrument, Bank L, Bank R) on the main unit's output.
**All eight lit at full brightness** — velocity is only on/off (any value >= 1 = on). No PWM dimming
via MIDI.

Side find: `options.devices` is `["extender", "main"]`, so `devices[0]` is the **extender** — pick
the main unit via `!device.ports.isExtender` when you need `ports.output` of the Pro X itself.
Also: Cubase's Duktape is ES5 — no `Array.prototype.find` (use loops / `filter`).

## 2. Clock sources available to a script (Cubase 16, measured)

A software "dim" needs LED toggling at >= ~25-50 Hz (persistence of vision). What the API gives:

| Source | Behaviour |
|---|---|
| `page.mOnIdle = (context, mapping) => …` | **~9.1 Hz**, very steady (~109 ms): `#50` at 5542 ms, `#100` at 11006 ms, `#150` at 16472 ms, `#200` at 22003 ms. Not used by the engine — free to use. |
| `driver.mOnIdle` | The engine assigns it in `makeTimerUtils`. Re-assigning/wrapping it from a definition does **not** work: the host keeps calling the original function (a wrapper never got called). Piggyback through `timerUtils.setTimeout(context, id, cb, 0.001)`, which fires once per idle tick (~11 Hz). |
| `makeRepeating(delaySeconds, rateHz)` on an action binding | **Dead on Cubase 16**: fires once (`mOnActivate` tick #1) and never repeats — tested `(1, 1)` (the exact legacy-timer parameters), `(1, 25)` and `(0.01, 25)`. The legacy timer hack in `src/util/timer.ts` therefore cannot be relied on. |
| `performance.now()` | Milliseconds, monotonic — fine for time math. |
| `timerUtils` + `driver.mOnIdle` | ~11 Hz in practice (1 ms timeout fires on every idle tick). |

Combined `page.mOnIdle` + engine idle tick ≈ 20 callbacks/s, but they are two independent,
unsynchronised clocks whose gaps clump (10-100 ms apart) — not a usable uniform clock.

## 3. What was tried for "dim" (encoder-assign row: inactive pages blink, active page solid)

1. `timerUtils.setTimeout(0.03)` + 3-tick pattern (1/3 duty) → ~500 ms blink cycle (idle cadence
   is the ceiling). Commit `a9260fc`.
2. `makeRepeating(0.01, 25)` action-binding clock → no ticks at all. Commit `363ac44`.
3. Diagnostic build measuring both idle callbacks + 3 `makeRepeating` variants → table above. Commit
   `dfc8e1c`.
4. Both clocks toggling a shared phase → 20 flips/s but erratic ("looks broken": 10 ms pulses next to
   150 ms gaps; when callbacks stall the LED freezes, e.g. fully bright). Commit `b890ac1`.
5. Wall-clock-quantised 50 ms frames, pattern ON/OFF/OFF, sampled by both clocks → only 4-6 LED
   changes/s; samples randomly miss the 50 ms "on" frame → "Morse" jitter. Commit `44cdb58`.
6. Final regular variant: `page.mOnIdle` only, toggle every tick → uniform 50/50 duty, **~4.6 Hz**
   steady blink. Commit `da15c33`. Verdict: reads as "blinking", not "dimming" → **abandoned for the
   half-power goal**; kept as a possible "inactive/armed" cue.

Conclusion: hardware will not dim, and the API's idle callbacks (~9-11 Hz, jittery when combined)
are an order of magnitude too slow for a POV dim. Blinking is the only software option, and the
fastest *regular* blink is ~4.6 Hz.

## 4. Recipe: blinking a button LED (if needed later)

What the prototype in `probe/led-blink` did:

- `LedButton` (`src/decorators/surface-elements/LedButton.ts`): the single output is
  `sendNoteOn(context, velocity)` → `MidiOutputPort.sendNoteOn` → `[0x90 + channel, note, Boolean(velocity) * 0x7f]`.
  Added `setBlinkEnabled(enabled)` (module-level registry list), `isLedLogicallyOn(context)`
  (`ledValue.get(context)`), and `applyBlinkPhase(context, phaseOn)` which **only acts while the
  button is logically off** (`ledValue === 0`) — a logically-on button (host/engine state or press
  echo) is left to the normal solid-127 path.
- Clock: `page.mOnIdle = (context) => { phaseOn = !phaseOn; for each blink button
  applyBlinkPhase(context, phaseOn); }` → steady 9.1 Hz tick → 4.6 Hz blink, 50/50 duty. For slower /
  dimmer-looking: keep a tick counter and use e.g. 3-tick pattern ON/OFF/OFF (3 Hz, 33 % duty).
- `EncoderPageGroup`: call `activatorButton.setBlinkEnabled(true)` on `this.activatorButtons` (the 6
  encoder-assign buttons; active page gets `setLedValue(1)` and stays solid, others get `0` and
  blink). — *Prototype (blink-when-off) only. The production implementation is the encoder-view
  scheme above: all six lit by default, the selected view's button blinks (`setBlinkAlways`).*
- Gotchas:
  - Don't toggle phase from two clocks (see 3.4).
  - The LEDs freeze at the last phase while Cubase's idle callbacks stall (UI busy).
  - `LedButton.onSurfaceValueChange` / `shadowValue` echo the pressed state (solid) as usual.
  - Button LED notes on the main unit (`bindControlSectionElements`, `40 + index`): 40 Track,
    41 Send, 42 Pan, 43 Plug-In, 44 EQ, 45 Instrument, 46 Bank L, 47 Bank R, 48/49 Channel L/R,
    54-61 F1-F8, 62-69 function layer 2. Channel strip buttons: `row * 8 + channel` (0-31).
  - On activation the engine sends note-offs for notes 0-0x75 (`bindLifecycleEvents.resetLeds`) —
    blinking resumes from the ticker afterwards.
