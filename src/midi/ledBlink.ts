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
  if (active !== blinkGateActive) {
    console.log(`[led-blink] gate -> ${active}`);
  }
  blinkGateActive = active;
}

/**
 * Blink ticker for `LedButton`s registered via `setBlinkWhenOn(true)`.
 *
 * Phase toggling happens on `page.mOnIdle` (~9.1 Hz on Cubase 16; measured — see
 * `docs/led-blink-findings.md`), giving a uniform 50 % duty blink at ~4.6 Hz.
 *
 * In addition, the engine's `timerUtils` idle tick (~11 Hz `driver.mOnIdle`) re-sends the *current*
 * phase without toggling. On the XS, occasional LED messages are ignored when several LEDs blink
 * at once (observed: strip 8 record LED holds its state for a double beat although the message was
 * sent in lockstep) — the re-assert corrects such a lost message within ~50-90 ms.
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
      try {
        button.applyBlinkPhase(context, phaseOn);
      } catch (error) {
        console.log(`[led-blink] ${source} phase error on note ${button.getNote()}: ${String(error)}`);
      }
    }
  };

  // Clock 1: toggle the phase on every `page.mOnIdle` tick.
  page.mOnIdle = (context) => {
    try {
      if (!reassertStarted) {
        reassertStarted = true;
        scheduleReassert(context);
      }
      if (blinkGateActive) {
        phaseOn = !phaseOn;
        applyPhaseToAll(context, "page.mOnIdle");
      } else if (wasGateActive) {
        // Gate turned off (recording stopped): restore the normal solid LED states.
        console.log("[led-blink] gate closed -> restoring solid LEDs");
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
        if (blinkGateActive) {
          applyPhaseToAll(tickContext, "timerUtils");
        }
        scheduleReassert(tickContext);
      },
      0.001,
    );
  };
}
