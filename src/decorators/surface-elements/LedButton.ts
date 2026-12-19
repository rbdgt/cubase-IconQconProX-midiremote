import { MidiPortPair } from "/midi/MidiPortPair";
import { CallbackCollection, ContextVariable } from "/util";

interface LedButtonOptions {
  /**
   * The position and size of the button. If omitted, the button will be hidden.
   */
  position?: [x: number, y: number, w: number, h: number];

  /**
   * Whether or not the button belongs to a channel on the device. Defaults to `false`.
   */
  isChannelButton?: boolean;
}

/** Blink gating modes for buttons registered with `setBlinkWhenOn`. */
export type BlinkMode = "gate" | "forceOnly" | "gateOrForce";

/** LED test mode: when true, every control-panel (non-channel-strip) button LED is forced ON. */
let allLedsForcedOn = false;
const allLedButtons: Array<{ refreshLed: (context: MR_ActiveDevice) => void }> = [];
const ledForceListeners: Array<(context: MR_ActiveDevice, forced: boolean) => void> = [];

export const isLedForceOn = () => allLedsForcedOn;

/** Listeners notified when LED test mode toggles (encoder page groups re-apply view-button LEDs). */
export function addLedForceListener(
  callback: (context: MR_ActiveDevice, forced: boolean) => void,
) {
  ledForceListeners.push(callback);
}

/**
 * Toggles LED "dim room" mode: every control-panel button LED is forced ON, except the active
 * view/assignment button which is inverted (selected = off/dim, unselected = on). Channel-strip
 * buttons are excluded. Turning it off restores each button from its logical state.
 */
export function setAllButtonLedsForcedOn(context: MR_ActiveDevice, forced: boolean) {
  allLedsForcedOn = forced;
  for (const listener of ledForceListeners) {
    try {
      listener(context, forced);
    } catch (error) {
      console.log("[led-test] listener failed: " + error);
    }
  }
  for (const button of allLedButtons) {
    button.refreshLed(context);
  }
}

class LedButtonDecorator {
  /**
   * Binding the button's `mSurfaceValue` to a host function may alter it to not change when the
   * button is pressed. In order to reliably detect when the button is pressed, we create a
   * `shadowValue` variable that is bound to the same note.
   */
  private shadowValue = this.surface.makeCustomValueVariable("LedButtonProxy");
  private ledValue = new ContextVariable(0);
  /** Logical LED state as last set by `setLedValue` or echoed from the surface value change. */
  private logicalOn = new ContextVariable(0);

  private ports?: MidiPortPair;
  private channelNumber?: number;
  private note?: number;

  constructor(
    private surface: MR_DeviceSurface,
    private button: MR_Button,
    private readonly options: LedButtonOptions,
  ) {}

  onSurfaceValueChange = new CallbackCollection(this.button.mSurfaceValue, "mOnProcessValueChange");

  private forceExempt = false;

  /** Allows this button (the active view button) to show OFF while LED force mode is active. */
  setForceExempt = (exempt: boolean) => {
    this.forceExempt = exempt;
  };

  private isForcedOn() {
    return allLedsForcedOn && !this.options.isChannelButton && !this.forceExempt;
  }

  sendNoteOn = (context: MR_ActiveDevice, velocity: number | boolean) => {
    this.sendNoteOnRaw(context, this.isForcedOn() ? 1 : velocity);
  };

  private sendNoteOnRaw = (context: MR_ActiveDevice, velocity: number | boolean) => {
    if (
      this.ports &&
      typeof this.channelNumber !== "undefined" &&
      typeof this.note !== "undefined"
    ) {
      this.ports.output.sendNoteOn(context, this.note, velocity, this.channelNumber);
    }
  };

  /** Re-sends this button's LED from its current state (or forced ON in LED test mode). */
  refreshLed = (context: MR_ActiveDevice) => {
    const forced = allLedsForcedOn && !this.options.isChannelButton && !this.forceExempt;
    this.sendNoteOnRaw(context, forced ? 1 : this.logicalOn.get(context) ? 1 : 0);
  };

  setLedValue = (context: MR_ActiveDevice, value: number) => {
    this.ledValue.set(context, value);
    this.logicalOn.set(context, value ? 1 : 0);
    this.sendNoteOn(context, value);
  };

  /**
   * Applies a host-driven LED state (e.g. a value-bound channel button) without leaving a
   * persistent `ledValue` override behind. Using `setLedValue(1)` on a host-bound button made the
   * LED stick ON because `onSurfaceValueChange` sends `newValue || ledValue`.
   */
  applyHostLedValue = (context: MR_ActiveDevice, value: boolean | number) => {
    this.logicalOn.set(context, value ? 1 : 0);
    this.ledValue.set(context, 0);
    this.sendNoteOn(context, value ? 1 : 0);
  };

  bindToNote = (ports: MidiPortPair, note: number, channelNumber = 0) => {
    this.ports = ports;
    this.channelNumber = channelNumber;
    this.note = note;

    this.button.mSurfaceValue.mMidiBinding
      .setInputPort(ports.input)
      .bindToNote(channelNumber, note);
    this.onSurfaceValueChange.addCallback((context, newValue) => {
      this.logicalOn.set(context, newValue ? 1 : 0);
      this.sendNoteOn(context, newValue || this.ledValue.get(context));
    });

    // Binding the button's mSurfaceValue to a host function may alter it to not change when the
    // button is pressed. Hence, `shadowValue` is used to make the button light up while it's
    // pressed.
    this.shadowValue.mMidiBinding.setInputPort(ports.input).bindToNote(channelNumber, note);
    if (allLedButtons.indexOf(this) < 0) {
      allLedButtons.push(this);
    }
    this.shadowValue.mOnProcessValueChange = (context, newValue) => {
      if (newValue) {
        for (const callback of this.pressCallbacks) {
          callback(context);
        }
      }
      this.sendNoteOn(
        context,
        newValue ||
          this.button.mSurfaceValue.getProcessValue(context) ||
          this.ledValue.get(context),
      );
    };

    if (this.options.isChannelButton) {
      // Turn the button's LED off when it becomes unassigned
      this.button.mSurfaceValue.mOnTitleChange = (context, title) => {
        if (title === "") {
          this.logicalOn.set(context, 0);
          this.sendNoteOn(context, 0);
        }
      };
    }
  };

  /**
   * Returns whether `bindToNote()` has already been called on this button.
   */
  isBoundToNote = () => {
    return Boolean(this.ports);
  };

  private blinkWhenOn = false;
  private blinkMode: BlinkMode = "gate";

  /**
   * Makes the button LED blink while it is logically on (when the LED would otherwise be solid).
   * While the button is logically off, the LED just stays off. The blinking is driven by the ticker
   * in `/midi/ledBlink` (see `docs/led-blink-findings.md`). Modes:
   *  - `"gate"`: blinks only while the recording blink gate is active (record button);
   *  - `"forceOnly"`: blinks only while the LED "all on" (dim-room) toggle mode is active
   *    (transport state buttons, so active vs. merely force-lit is distinguishable);
   *  - `"gateOrForce"`: either of the two.
   */
  setBlinkWhenOn = (enabled: boolean, mode: BlinkMode = "gate") => {
    this.blinkWhenOn = enabled;
    this.blinkMode = enabled ? mode : "gate";
    const index = blinkButtons.indexOf(this);
    if (enabled && index < 0) {
      blinkButtons.push(this);
    } else if (!enabled && index >= 0) {
      blinkButtons.splice(index, 1);
    }
  };

  getBlinkMode = () => {
    return this.blinkMode;
  };

  getNote = () => {
    return this.note;
  };

  private pressCallbacks: Array<(context: MR_ActiveDevice) => void> = [];

  /** Registers a callback that is invoked whenever the button is physically pressed. */
  addPressCallback = (callback: (context: MR_ActiveDevice) => void) => {
    this.pressCallbacks.push(callback);
  };

  /**
   * Called by the blink ticker for every blink-enabled button. Only acts while the button is
   * logically on; the off state is handled by the normal LED paths.
   */
  applyBlinkPhase = (context: MR_ActiveDevice, phaseOn: boolean) => {
    if (!this.blinkWhenOn || !this.logicalOn.get(context)) {
      return;
    }
    const velocity = phaseOn ? 1 : 0;
    // Send twice back-to-back: the XS occasionally ignores a single LED message when several
    // LEDs blink at once (observed on its strip 8 record LED) — the duplicate makes a lost
    // toggle much less likely. Use the raw send so the LED force mode does not override the
    // blink phase (active transport buttons must blink in the "all on" toggle mode).
    this.sendNoteOnRaw(context, velocity);
    this.sendNoteOnRaw(context, velocity);
  };

  /**
   * Restores the normal solid LED state (called by the blink ticker when blinking is gated off,
   * e.g. when recording stops).
   */
  applyBlinkSolid = (context: MR_ActiveDevice) => {
    if (!this.blinkWhenOn) {
      return;
    }
    if (allLedsForcedOn && this.blinkMode !== "gate") {
      // Keep blinking in the "all on" toggle mode.
      return;
    }
    this.sendNoteOn(context, this.logicalOn.get(context) ? 1 : 0);
  };
}

/** Buttons registered for LED blinking (read by the blink ticker). */
const blinkButtons: LedButtonDecorator[] = [];

export function getBlinkButtons() {
  return blinkButtons;
}

/**
 * An extension to MR_Button that
 *
 *  * provides a `setLedValue` method which can be used to enable or disable the button's LED
 *    independently of the button's `mSurfaceValue`.
 *  * always lights up the button's LED while the button is being held down
 *  * can be configured to be invisible
 */
export class LedButton extends LedButtonDecorator {
  constructor(surface: MR_DeviceSurface, options: LedButtonOptions = {}) {
    const button: MR_Button = options.position
      ? surface.makeButton(...options.position)
      : {
          mSurfaceValue: surface.makeCustomValueVariable("HiddenLedButton"),
          setControlLayer: () => button,
          setShapeCircle: () => button,
          setShapeRectangle: () => button,
          setTypePush: () => button,
          setTypeToggle: () => button,
        };

    super(surface, button, options);

    return Object.assign(button, this);
  }
}

// TS merges this declaration with the `LedButton` class above
export interface LedButton extends MR_Button {
  setControlLayer: (controlLayer: MR_ControlLayer) => LedButton;
  setShapeCircle: () => LedButton;
  setShapeRectangle: () => LedButton;
  setTypePush: () => LedButton;
  setTypeToggle: () => LedButton;
}
