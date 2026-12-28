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

  sendNoteOn = (context: MR_ActiveDevice, velocity: number | boolean) => {
    if (
      this.ports &&
      typeof this.channelNumber !== "undefined" &&
      typeof this.note !== "undefined"
    ) {
      this.ports.output.sendNoteOn(context, this.note, velocity, this.channelNumber);
    }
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
  /** Blinks while logically on whenever the ticker runs — independent of the recording gate. */
  private blinkAlways = false;

  private updateBlinkRegistration = () => {
    const shouldRegister = this.blinkWhenOn || this.blinkAlways;
    const index = blinkButtons.indexOf(this);
    if (shouldRegister && index < 0) {
      blinkButtons.push(this);
    } else if (!shouldRegister && index >= 0) {
      blinkButtons.splice(index, 1);
    }
  };

  /**
   * Makes the button LED blink while it is logically on (when the LED would otherwise be solid)
   * and the recording blink gate is active. While the button is logically off, the LED just stays
   * off. The blinking is driven by the tempo-synced ticker in `/midi/ledBlink` (one full blink per
   * project-tempo beat; see `docs/led-blink-findings.md`).
   */
  setBlinkWhenOn = (enabled: boolean) => {
    this.blinkWhenOn = enabled;
    this.updateBlinkRegistration();
  };

  /**
   * Makes the button LED blink whenever it is logically on, regardless of the recording blink
   * gate — e.g. the active encoder-view button (see `EncoderPageGroup`). Toggle it off to return
   * to a solid LED (`setLedValue` re-sends the solid state).
   */
  setBlinkAlways = (enabled: boolean) => {
    this.blinkAlways = enabled;
    this.updateBlinkRegistration();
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
   * logically on and a blink mode is active: `setBlinkAlways` blinks unconditionally,
   * `setBlinkWhenOn` only while the recording gate is active (`recordingGateActive`).
   */
  applyBlinkPhase = (
    context: MR_ActiveDevice,
    phaseOn: boolean,
    recordingGateActive = false,
  ) => {
    // "On" = the logical state (host value / press echo) OR the sticky `setLedValue` override: a
    // physical press/release echo resets `logicalOn` to 0, but a button held on with `setLedValue`
    // (e.g. the encoder-view buttons) must keep blinking.
    if (!this.logicalOn.get(context) && !this.ledValue.get(context)) {
      return;
    }
    if (!this.blinkAlways && !(this.blinkWhenOn && recordingGateActive)) {
      return;
    }
    const velocity = phaseOn ? 1 : 0;
    // Send twice back-to-back: the XS occasionally ignores a single LED message when several
    // LEDs blink at once (observed on its strip 8 record LED) — the duplicate makes a lost
    // toggle much less likely.
    this.sendNoteOn(context, velocity);
    this.sendNoteOn(context, velocity);
  };

  /**
   * Restores the normal solid LED state (called by the blink ticker when blinking is gated off,
   * e.g. when recording stops).
   */
  applyBlinkSolid = (context: MR_ActiveDevice) => {
    if (!this.blinkWhenOn) {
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
