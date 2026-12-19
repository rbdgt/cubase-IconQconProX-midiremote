import { getBlinkButtons } from "/decorators/surface-elements/LedButton";
import { TimerUtils } from "/util";

/**
 * Global blink gate. Registered buttons without a per-button gate override blink while the gate is
 * active; when it is inactive they show their normal solid state. The mapping opens the gate while
 * recording is actually happening (`mTransport.mValue.mStart` && `mTransport.mValue.mRecord`, see
 * `src/mapping/control.ts`).
 */
let blinkGateActive = false;

export function setLedBlinkGate(active: boolean) {
  blinkGateActive = active;
}

/**
 * Blink ticker for `LedButton`s registered via `setBlinkWhenOn(true[, gate])`.
 *
 * A button blinks while its gate is active: the per-button gate override if registered (e.g. the
 * Solo button blinks while any channel is soloed), otherwise the global `blinkGateActive` (record
 * gate). Phase toggling happens on `page.mOnIdle` (~9.1 Hz on Cubase 16; measured — see
 * `docs/led-blink-findings.md`), giving a uniform 50 % duty blink at ~4.6 Hz.
 *
 * Robustness (learned on the XS, whose strip 8 record LED occasionally ignored a single LED
 * message when several LEDs blinked at once, although it was sent in lockstep):
 *  - every phase write is sent twice back-to-back (`LedButton.applyBlinkPhase`),
 *  - the send order is rotated on every call in case message loss is positional,
 *  - the engine's `timerUtils` idle tick (~11 Hz `driver.mOnIdle`) re-sends the current phase
 *    without toggling, so a lost message self-corrects within ~50-90 ms.
 */
export function startLedBlinkTicker(page: MR_FactoryMappingPage, timerUtils: TimerUtils) {
  let phaseOn = true;

  // Per-button blinking state, indexed like `getBlinkButtons()` (stable registration order).
  let wasBlinking: boolean[] = [];

  let rotateOffset = 0;

  const isGateActive = (button: ReturnType<typeof getBlinkButtons>[number]) => {
    const override = button.getBlinkGateOverride();
    return override ? override() : blinkGateActive;
  };

  // Clock 1: toggle the phase on every `page.mOnIdle` tick.
  page.mOnIdle = (context) => {
    try {
      if (!reassertStarted) {
        reassertStarted = true;
        scheduleReassert(context);
      }
      const buttons = getBlinkButtons();
      const count = buttons.length;
      let anyGateActive = false;
      for (let i = 0; i < count; i++) {
        if (isGateActive(buttons[i])) {
          anyGateActive = true;
          break;
        }
      }
      if (anyGateActive) {
        phaseOn = !phaseOn;
      }
      // Rotate the send order every call so no LED is always last (or first) in the burst, in
      // case message loss is positional.
      const start = count > 0 ? rotateOffset++ % count : 0;
      for (let i = 0; i < count; i++) {
        const index = (start + i) % count;
        const button = buttons[index];
        try {
          const active = isGateActive(button);
          if (active) {
            button.applyBlinkPhase(context, phaseOn);
          } else if (wasBlinking[index]) {
            // Gate closed for this button: restore its normal solid LED state.
            button.applyBlinkSolid(context);
          }
          if (active !== Boolean(wasBlinking[index])) {
            console.log(
              "[led-blink] note " + button.getNote() + " blinking -> " + active,
            );
          }
          wasBlinking[index] = active;
        } catch (error) {
          console.log(
            `[led-blink] page.mOnIdle phase error on note ${button.getNote()}: ${String(error)}`,
          );
        }
      }
    } catch (error) {
      console.log("[led-blink] error: " + String(error));
    }
  };

  // Clock 2: re-assert the current phase on the engine's timerUtils idle tick (no toggle).
  let reassertStarted = false;
  let tickNo = 0;
  const scheduleReassert = (context: MR_ActiveDevice) => {
    const tick = ++tickNo;
    timerUtils.setTimeout(
      context,
      `ledBlinkReassert-${tick}`,
      (tickContext) => {
        const buttons = getBlinkButtons();
        const count = buttons.length;
        for (let i = 0; i < count; i++) {
          try {
            if (isGateActive(buttons[i])) {
              buttons[i].applyBlinkPhase(tickContext, phaseOn);
            }
          } catch (error) {
            console.log(
              `[led-blink] timerUtils phase error on note ${buttons[i].getNote()}: ${String(error)}`,
            );
          }
        }
        scheduleReassert(tickContext);
      },
      0.001,
    );
  };
}