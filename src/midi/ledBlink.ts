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

/** Current project tempo in BPM (default 120 until the host reports it). */
let blinkTempoBPM = 120;

export function setBlinkTempoBPM(tempoBPM: number) {
  if (tempoBPM > 0) {
    blinkTempoBPM = tempoBPM;
  }
}

/**
 * Blink ticker for `LedButton`s registered via `setBlinkWhenOn(true)`.
 *
 * The blink phase is derived from the project tempo: one full 50 % on / 50 % off blink per beat,
 * with the beat position advanced by elapsed wall-clock time * BPM / 60 (tempo from
 * `host.mTransport.mTimeDisplay.mOnChangeTempoBPM`, default 120 BPM). Both clocks below
 * (`page.mOnIdle` ~9.1 Hz and the `timerUtils` idle tick ~11 Hz) advance and apply the same phase,
 * giving ~50 ms phase resolution. See `docs/led-blink-findings.md`.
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
  let beatPosition = 0;
  let lastUpdateTime = 0;
  let wasGateActive = false;

  let rotateOffset = 0;

  // Tempo-synced phase: one full blink (50 % on / 50 % off) per beat. Beat position advances by
  // elapsed wall-clock time * BPM / 60, so tempo changes adjust the rate smoothly. Both the
  // page.mOnIdle (~9.1 Hz) and timerUtils (~11 Hz) clocks feed this -> ~50 ms phase resolution.
  const updatePhase = () => {
    const now = performance.now();
    const dtSeconds = lastUpdateTime === 0 ? 0 : Math.min(0.5, Math.max(0, (now - lastUpdateTime) / 1000));
    lastUpdateTime = now;
    beatPosition = (beatPosition + dtSeconds * (blinkTempoBPM / 60)) % 1;
    phaseOn = Math.floor(beatPosition * 2) % 2 === 0;
  };

  const applyPhaseToAll = (context: MR_ActiveDevice, source: string) => {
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

  // Clock 1: page.mOnIdle (~9.1 Hz) - advances the tempo-synced phase and applies it.
  page.mOnIdle = (context) => {
    try {
      if (!reassertStarted) {
        reassertStarted = true;
        scheduleReassert(context);
      }
      updatePhase();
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

  // Clock 2: the engine's timerUtils idle tick (~11 Hz) - advances the same phase (improves
  // resolution) and re-asserts it so a lost LED message self-corrects quickly.
  let reassertStarted = false;
  let tickNo = 0;
  const scheduleReassert = (context: MR_ActiveDevice) => {
    const tick = ++tickNo;
    timerUtils.setTimeout(
      context,
      `ledBlinkReassert-${tick}`,
      (tickContext) => {
        updatePhase();
        applyPhaseToAll(tickContext, "timerUtils");
        scheduleReassert(tickContext);
      },
      0.001,
    );
  };
}
