import { isJogWheelSuppressed } from "/mapping/jogWheelGate";
import { RelativeSignedBitCCHandler } from "/midi/RelativeSignedBitCCHandler";

class JogWheelDecorator {
  private differenceReceiver = new RelativeSignedBitCCHandler(this.surface);
  private jogCallbacks: ((context: MR_ActiveDevice, integerDifference: number) => void)[] = [];

  constructor(
    private surface: MR_DeviceSurface,
    private knob: MR_Knob,
  ) {}

  mKnobModeEnabledValue = this.surface.makeCustomValueVariable("jogWheelKnobModeEnabled");
  mJogRightValue = this.surface.makeCustomValueVariable("jogWheelJogRight");
  mJogLeftValue = this.surface.makeCustomValueVariable("jogWheelJogLeft");
  /**
   * Host-command outputs (Jog / Nudge / Zoom bindings live on these). Only pulsed while the wheel
   * is not suppressed by the active encoder view, so paging views never scrub/jog the project.
   */
  mJogCommandLeftValue = this.surface.makeCustomValueVariable("jogWheelCommandLeft");
  mJogCommandRightValue = this.surface.makeCustomValueVariable("jogWheelCommandRight");

  /**
   * Registers a callback that receives every jog step (negative = left, positive = right).
   * Unlike `mJogLeftValue/mJogRightValue.mOnProcessValueChange` this also fires for values set
   * programmatically via `setProcessValue`, which the value variables alone do not report.
   */
  addJogCallback = (callback: (context: MR_ActiveDevice, integerDifference: number) => void) => {
    this.jogCallbacks.push(callback);
  };

  bindToControlChange = (input: MR_DeviceMidiInput, controlChangeNumber: number) => {
    this.differenceReceiver.bindToCC(input, controlChangeNumber);

    this.differenceReceiver.onDifferenceReceived = (context, difference, integerDifference) => {
      if (this.mKnobModeEnabledValue.getProcessValue(context)) {
        this.knob.mSurfaceValue.setProcessValue(
          context,
          Math.max(0, Math.min(1, this.knob.mSurfaceValue.getProcessValue(context) + difference)),
        );
      } else {
        // Handle jog events
        if (integerDifference !== 0) {
          const isLeft = integerDifference < 0;
          // Raw event outputs (used by encoder page wheel paging / callbacks).
          if (isLeft) {
            this.mJogLeftValue.setProcessValue(context, 1);
          } else {
            this.mJogRightValue.setProcessValue(context, 1);
          }
          // Host command outputs (Jog / Nudge / Zoom) — suppressed while an encoder view uses the
          // wheel for paging so no scrubbing occurs.
          if (!isJogWheelSuppressed(context)) {
            if (isLeft) {
              this.mJogCommandLeftValue.setProcessValue(context, 1);
            } else {
              this.mJogCommandRightValue.setProcessValue(context, 1);
            }
          }
          for (const callback of this.jogCallbacks) {
            callback(context, integerDifference);
          }
        }
      }
    };
  };
}

/**
 * Handles a jog wheel by extending an MR_Knob
 */
export class JogWheel extends JogWheelDecorator {
  constructor(surface: MR_DeviceSurface, x: number, y: number, w: number, h: number) {
    const knob = surface.makeKnob(x, y, w, h);

    super(surface, knob);

    return Object.assign(knob, this);
  }
}

// TS merges this declaration with the `JogWheel` class above
export interface JogWheel extends MR_Knob {}
