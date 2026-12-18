import { getBlinkButtons } from "/decorators/surface-elements/LedButton";

/**
 * Global blink gate. Registered buttons only blink while the gate is active; when it is inactive
 * they show their normal solid state. The mapping opens the gate while the transport is actually
 * running (`mTransport.mValue.mStart`, see `src/mapping/control.ts`).
 */
let blinkGateActive = false;

export function setLedBlinkGate(active: boolean) {
  if (active !== blinkGateActive) {
    console.log(`[led-blink] gate -> ${active}`);
  }
  blinkGateActive = active;
}

/**
 * Blink ticker for `LedButton`s registered via `setBlinkWhenOn(true)`.
 *
 * Toggles the LED phase for every registered button on each `page.mOnIdle` tick. `page.mOnIdle` is
 * the only fast, steady clock the MIDI Remote API offers (measured ~9.1 Hz on Cubase 16; see
 * `docs/led-blink-findings.md`), so toggling every tick yields a uniform 50 % duty blink at ~4.6 Hz
 * — the closest a blink can get to a dimmed LED on this hardware (the LED itself is binary and
 * `makeRepeating()` does not repeat on Cubase 16).
 */
export function startLedBlinkTicker(page: MR_FactoryMappingPage) {
  let phaseOn = true;
  let wasGateActive = false;

  page.mOnIdle = (context) => {
    try {
      const buttons = getBlinkButtons();
      if (blinkGateActive) {
        phaseOn = !phaseOn;
        for (let i = 0; i < buttons.length; i++) {
          try {
            buttons[i].applyBlinkPhase(context, phaseOn);
          } catch (error) {
            console.log(
              `[led-blink] phase error on note ${buttons[i].getNote()}: ${String(error)}`,
            );
          }
        }
      } else if (wasGateActive) {
        // Gate turned off (transport stopped): restore the normal solid LED states.
        console.log("[led-blink] gate closed -> restoring solid LEDs");
        for (let i = 0; i < buttons.length; i++) {
          buttons[i].applyBlinkSolid(context);
        }
      }
      wasGateActive = blinkGateActive;
    } catch (error) {
      console.log("[led-blink] error: " + String(error));
    }
  };
}
