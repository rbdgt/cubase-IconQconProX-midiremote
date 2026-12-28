import { MidiPortPair } from "/midi/MidiPortPair";
import { RelativeSignedBitCCHandler } from "/midi/RelativeSignedBitCCHandler";
import { CallbackCollection, ObservableContextVariable } from "/util";

export enum EncoderDisplayMode {
  SingleDot = 0,
  BoostOrCut = 1,
  Wrap = 2,
  Spread = 3,
}

/**
 * Speed-based acceleration of the rotary encoders (2026-12-28).
 *
 * Cubase maps every relative CC unit to 1/127 of the bound parameter's normalized range (measured
 * in bug log P6: `diff=1/127`) and the hardware sends a fixed ±1 per CC (Pro XS: one CC per two
 * physical detents). The MIDI Remote API has no sensitivity setting for value bindings, so fast
 * turning is accelerated from the script: a shadow `RelativeSignedBitCCHandler` (the same
 * mechanism the jog wheel uses) watches the encoder CC and adds `(factor - 1)` steps via
 * `mEncoderValue.setProcessValue` whenever the time between two CC messages drops below a
 * threshold. `factor = 1` (slow turning) leaves the behaviour completely untouched.
 */
const ENCODER_ACCELERATION_THRESHOLDS_MS: ReadonlyArray<{ maxIntervalMs: number; factor: number }> =
  [
    { maxIntervalMs: 30, factor: 8 },
    { maxIntervalMs: 60, factor: 4 },
    { maxIntervalMs: 120, factor: 2 },
  ];

const encoderAccelerationFactor = (intervalMs: number) => {
  for (const { maxIntervalMs, factor } of ENCODER_ACCELERATION_THRESHOLDS_MS) {
    if (intervalMs < maxIntervalMs) {
      return factor;
    }
  }
  return 1;
};

class LedPushEncoderDecorator {
  constructor(
    private surface: MR_DeviceSurface,
    private encoder: MR_PushEncoder,
  ) {}

  displayMode = new ObservableContextVariable(EncoderDisplayMode.SingleDot);

  mOnEncoderValueTitleChange = new CallbackCollection(this.encoder.mEncoderValue, "mOnTitleChange");

  private lastTurnTimestamp = 0;
  private accelerationLogCounter = 0;

  bindToMidi = (ports: MidiPortPair, channelIndex: number) => {
    this.encoder.mEncoderValue.mMidiBinding
      .setInputPort(ports.input)
      .bindToControlChange(0, 16 + channelIndex)
      .setTypeRelativeSignedBit();

    this.encoder.mPushValue.mMidiBinding.setInputPort(ports.input).bindToNote(0, 32 + channelIndex);

    // Speed-based acceleration (see `ENCODER_ACCELERATION_THRESHOLDS_MS`). The direct binding
    // above still contributes its own ±1/127 step per CC; the shadow handler only adds the extra
    // `(factor - 1)` steps. Both act as deltas, so the order of the two callbacks does not matter.
    const speedReceiver = new RelativeSignedBitCCHandler(this.surface);
    speedReceiver.bindToCC(ports.input, 16 + channelIndex);
    speedReceiver.onDifferenceReceived = (context, _difference, integerDifference) => {
      const now = performance.now();
      const intervalMs = this.lastTurnTimestamp > 0 ? now - this.lastTurnTimestamp : Infinity;
      this.lastTurnTimestamp = now;

      const factor = encoderAccelerationFactor(intervalMs);

      if (factor > 1) {
        const currentValue = this.encoder.mEncoderValue.getProcessValue(context);
        const nextValue = currentValue + ((factor - 1) * integerDifference) / 0x7f;
        this.encoder.mEncoderValue.setProcessValue(context, Math.max(0, Math.min(1, nextValue)));
      }

      // Calibration log: every accelerated CC plus a sparse sample of the rest.
      if (factor > 1 || (this.accelerationLogCounter++ & 0x0f) === 0) {
        console.log(
          "[encoder-accel] " +
            (ports.isExtender ? "XS" : "Main") +
            " ch=" +
            channelIndex +
            " gap=" +
            (Number.isFinite(intervalMs) ? Math.round(intervalMs) : "-") +
            "ms diff=" +
            integerDifference +
            " factor=" +
            factor,
        );
      }
    };

    this.encoder.mEncoderValue.mOnProcessValueChange = (context, value) => {
      const displayMode = this.displayMode.get(context);

      const isCenterLedOn = value === (displayMode === EncoderDisplayMode.Spread ? 0 : 0.5);
      const position = 1 + Math.round(value * (displayMode === EncoderDisplayMode.Spread ? 5 : 10));

      ports.output.sendMidi(context, [
        0xb0,
        0x30 + channelIndex,
        (+isCenterLedOn << 6) + (displayMode << 4) + position,
      ]);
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
