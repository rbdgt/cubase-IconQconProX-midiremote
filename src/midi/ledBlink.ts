import { getBlinkButtons } from "/decorators/surface-elements/LedButton";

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

  page.mOnIdle = (context) => {
    phaseOn = !phaseOn;
    try {
      const buttons = getBlinkButtons();
      for (let i = 0; i < buttons.length; i++) {
        buttons[i].applyBlinkPhase(context, phaseOn);
      }
    } catch (error) {
      console.log("[led-blink] error: " + String(error));
    }
  };
}
