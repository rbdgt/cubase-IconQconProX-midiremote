import { MidiPortPair } from "/midi/MidiPortPair";
import { CallbackCollection, ObservableContextVariable } from "/util";

export enum EncoderDisplayMode {
  SingleDot = 0,
  BoostOrCut = 1,
  Wrap = 2,
  Spread = 3,
}

class LedPushEncoderDecorator {
  constructor(
    private surface: MR_DeviceSurface,
    private encoder: MR_PushEncoder,
  ) {}

  displayMode = new ObservableContextVariable(EncoderDisplayMode.SingleDot);

  mOnEncoderValueTitleChange = new CallbackCollection(this.encoder.mEncoderValue, "mOnTitleChange");

  private encoderValueCallbacks: Array<
    (context: MR_ActiveDevice, value: number, diff: number) => void
  > = [];

  /**
   * Registers a callback that runs on every `mEncoderValue` process value change, in addition to the
   * LED ring feedback. Other modules must use this instead of touching
   * `mEncoderValue.mOnProcessValueChange`: assigning replaces the LED ring handler, and *reading* a
   * host callback slot back throws (`DukValue is uninitialized`) and aborts the script load.
   */
  addEncoderValueCallback = (
    callback: (context: MR_ActiveDevice, value: number, diff: number) => void,
  ) => {
    this.encoderValueCallbacks.push(callback);
  };

  bindToMidi = (ports: MidiPortPair, channelIndex: number) => {
    this.encoder.mEncoderValue.mMidiBinding
      .setInputPort(ports.input)
      .bindToControlChange(0, 16 + channelIndex)
      .setTypeRelativeSignedBit();

    this.encoder.mPushValue.mMidiBinding.setInputPort(ports.input).bindToNote(0, 32 + channelIndex);

    this.encoder.mEncoderValue.mOnProcessValueChange = (
      context: MR_ActiveDevice,
      value: number,
      diff: number,
    ) => {
      const displayMode = this.displayMode.get(context);

      const isCenterLedOn = value === (displayMode === EncoderDisplayMode.Spread ? 0 : 0.5);
      const position = 1 + Math.round(value * (displayMode === EncoderDisplayMode.Spread ? 5 : 10));

      ports.output.sendMidi(context, [
        0xb0,
        0x30 + channelIndex,
        (+isCenterLedOn << 6) + (displayMode << 4) + position,
      ]);

      for (const callback of this.encoderValueCallbacks) {
        callback(context, value, diff);
      }
    };

    // Reset encoder LED ring when encoder becomes unassigned
    this.mOnEncoderValueTitleChange.addCallback((context, title) => {
      if (title === "") {
        ports.output.sendMidi(context, [0xb0, 0x30 + channelIndex, 0]);
      }
    });
  };
}

/**
 * Extends the MR_PushEncoder by LED ring handling
 */
export class LedPushEncoder extends LedPushEncoderDecorator {
  constructor(surface: MR_DeviceSurface, x: number, y: number, w: number, h: number) {
    const encoder = surface.makePushEncoder(x, y, w, h);

    super(surface, encoder);

    return Object.assign(encoder, this);
  }
}

// TS merges this declaration with the `LedPushEncoder` class above
export interface LedPushEncoder extends MR_PushEncoder {
  setControlLayer(controlLayer: MR_ControlLayer): LedPushEncoder;
}
