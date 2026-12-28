import { getBlinkButtons } from "/decorators/surface-elements/LedButton";
import { TimerUtils } from "/util";

/**
 * Global blink gate. Registered buttons only blink while the gate is active; when it is inactive
 * they show their normal solid state. The mapping opens the gate while recording is actually
 * happening (`mTransport.mValue.mStart` && `mTransport.mValue.mRecord`, see
 * `src/mapping/control.ts`).
 */
let blinkGateActive = false;

export function setLedBlinkGate(active: boolean) {
  blinkGateActive = active;
}

/** Full blink cycle (on + off) in milliseconds: 500 ms = 250 ms on / 250 ms off. */
const BLINK_PERIOD_MS = 500;

/**
 * Blink ticker for `LedButton`s registered via `setBlinkWhenOn(true)` / `setBlinkAlways(true)`.
 *
 * Fixed blink rate: one full 50 % on / 50 % off blink every `BLINK_PERIOD_MS` (500 ms). The phase
 * is sampled from the wall clock on every tick, so both clocks below (`page.mOnIdle` ~9.1 Hz and
 * the `timerUtils` idle tick ~11 Hz, ~50 ms resolution) agree and stalls self-correct. The previous
 * tempo-synced phase (one blink per project beat) was removed 2026-12-28 — the rate varied with the
 * project tempo. See `docs/led-blink-findings.md`.
 *
 * Robustness (learned on the XS, whose strip 8 record LED occasionally ignored a single LED
 * message when several LEDs blinked at once, although it was sent in lockstep):
 *  - every phase write is sent twice back-to-back (`LedButton.applyBlinkPhase`),
 *  - the send order is rotated on every call in case message loss is positional,
 *  - the engine's `timerUtils` idle tick (~11 Hz `driver.mOnIdle`) re-sends the current phase
 *    without toggling, so a lost message self-corrects within ~50-90 ms.
 */
export function startLedBlinkTicker(page: MR_FactoryMappingPage, timerUtils: TimerUtils) {
  let wasGateActive = false;

  let rotateOffset = 0;

  // Fixed-rate phase from the wall clock: half a period on, half off. Every tick just samples it
  // (no state to drift); both clock sources therefore always agree on the phase.
  const currentPhase = () => Math.floor(performance.now() / (BLINK_PERIOD_MS / 2)) % 2 === 0;

  const applyPhaseToAll = (context: MR_ActiveDevice, source: string) => {
    const phaseOn = currentPhase();
    const buttons = getBlinkButtons();
    const count = buttons.length;
    // Rotate the send order every call so no LED is always last (or first) in the burst, in case
    // message loss is positional.
    const start = count > 0 ? rotateOffset++ % count : 0;
    for (let i = 0; i < count; i++) {
      const button = buttons[(start + i) % count];
      try {
        // The button decides whether it blinks now: `setBlinkAlways` buttons blink irrespective
        // of the recording gate, `setBlinkWhenOn` buttons only while `blinkGateActive` is on.
        button.applyBlinkPhase(context, phaseOn, blinkGateActive);
      } catch (error) {
        console.log(`[led-blink] ${source} phase error on note ${button.getNote()}: ${String(error)}`);
      }
    }
  };

  // Clock 1: page.mOnIdle (~9.1 Hz) - applies the current wall-clock phase.
  page.mOnIdle = (context) => {
    try {
      if (!reassertStarted) {
        reassertStarted = true;
        scheduleReassert(context);
      }
      applyPhaseToAll(context, "page.mOnIdle");
      if (!blinkGateActive && wasGateActive) {
        // Gate turned off (recording stopped): restore the normal solid LED states of gated buttons.
        const buttons = getBlinkButtons();
        for (let i = 0; i < buttons.length; i++) {
          buttons[i].applyBlinkSolid(context);
        }
      }
      wasGateActive = blinkGateActive;
    } catch (error) {
      console.log("[led-blink] error: " + String(error));
    }
  };

  // Clock 2: the engine's timerUtils idle tick (~11 Hz) - re-applies the current phase so a lost
  // LED message self-corrects quickly and the phase resolution stays ~50 ms.
  let reassertStarted = false;
  let tickNo = 0;
  const scheduleReassert = (context: MR_ActiveDevice) => {
    const tick = ++tickNo;
    timerUtils.setTimeout(
      context,
      `ledBlinkReassert-${tick}`,
      (tickContext) => {
        applyPhaseToAll(tickContext, "timerUtils");
        scheduleReassert(tickContext);
      },
      0.001,
    );
  };
}
