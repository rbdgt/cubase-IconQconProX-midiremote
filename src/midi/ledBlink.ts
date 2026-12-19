import { getBlinkButtons, isLedForceOn } from "/decorators/surface-elements/LedButton";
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

/**
 * Blink ticker for `LedButton`s registered via `setBlinkWhenOn(true)`.
 *
 * Phase toggling happens on `page.mOnIdle` (~9.1 Hz on Cubase 16; measured — see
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
  let wasGateActive = false;

  let rotateOffset = 0;

  const applyPhaseToAll = (context: MR_ActiveDevice, source: string) => {
    const buttons = getBlinkButtons();
    const count = buttons.length;
    // Rotate the send order every call so no LED is always last (or first) in the burst, in case
    // message loss is positional.
    const start = count > 0 ? rotateOffset++ % count : 0;
    for (let i = 0; i < count; i++) {
      const button = buttons[(start + i) % count];
      const forceOn = isLedForceOn();
      const mode = button.getBlinkMode();
      const shouldBlink =
        mode === "gate"
          ? blinkGateActive
          : mode === "forceOnly"
            ? forceOn
            : blinkGateActive || forceOn;
      if (!shouldBlink) {
        continue;
      }
      try {
        button.applyBlinkPhase(context, phaseOn);
      } catch (error) {
        console.log(`[led-blink] ${source} phase error on note ${button.getNote()}: ${String(error)}`);
      }
    }
  };

  // Clock 1: toggle the phase on every `page.mOnIdle` tick (always-blinking buttons such as the
  // transport state buttons blink continuously while active; record-style buttons stay gated).
  page.mOnIdle = (context) => {
    try {
      if (!reassertStarted) {
        reassertStarted = true;
        scheduleReassert(context);
      }
      phaseOn = !phaseOn;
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

  // Clock 2: re-assert the current phase on the engine's timerUtils idle tick (no toggle).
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
