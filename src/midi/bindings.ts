import { MidiPortPair } from "./MidiPortPair";
import { JogWheel } from "/decorators/surface-elements/JogWheel";
import { Lamp } from "/decorators/surface-elements/Lamp";
import { LedButton } from "/decorators/surface-elements/LedButton";
import { AuthoredElement, MidiCcMode } from "/surfaces/types";

function applyCcMode(binding: MR_MidiBindingToControlChange, mode: MidiCcMode) {
  switch (mode) {
    case "relativeSignedBit":
      binding.setTypeRelativeSignedBit();
      break;
    case "relativeTwosComplement":
      binding.setTypeRelativeTwosComplement();
      break;
    case "relativeBinaryOffset":
      binding.setTypeRelativeBinaryOffset();
      break;
    case "absolute":
    default:
      binding.setTypeAbsolute();
      break;
  }
}

/** Returns whether `value` is an element produced by the surface `kit` factories. */
export function isAuthoredElement(value: any): value is AuthoredElement {
  return Boolean(value && typeof value === "object" && value.__midiRemoteAuthoredElement === true);
}

/**
 * Applies the MIDI binding described by an authored element to the given MIDI ports.
 *
 * Plain controls (knobs/faders) bind through the SDK's `mSurfaceValue.mMidiBinding`. Buttons and
 * lamps reuse the project's decorators, which handle LED note output.
 */
export function bindElement(authored: AuthoredElement, ports: MidiPortPair) {
  const element = authored.element;
  const midi = authored.midi;

  if (element instanceof JogWheel) {
    if (midi.kind === "cc") {
      element.bindToControlChange(ports.input, midi.number);
    }
    return;
  }

  if (element instanceof Lamp) {
    if (midi.kind === "note") {
      element.bindToNote(ports.output, midi.number);
    }
    return;
  }

  if (element instanceof LedButton) {
    if (midi.kind === "note") {
      element.bindToNote(ports, midi.number, midi.channel ?? 0);
    }
    return;
  }

  // Generic value element (MR_Knob / MR_Fader): bind via the SDK.
  const surfaceValue = (element as any).mSurfaceValue as MR_SurfaceElementValue;
  const binding = surfaceValue.mMidiBinding.setInputPort(ports.input);

  if (midi.kind === "cc") {
    const mode = midi.mode ?? "absolute";
    if (midi.output ?? mode === "absolute") {
      binding.setOutputPort(ports.output);
    }
    const ccBinding = binding.bindToControlChange(midi.channel ?? 0, midi.number);
    applyCcMode(ccBinding, mode);
  } else if (midi.kind === "pitchBend") {
    if (midi.output ?? true) {
      binding.setOutputPort(ports.output);
    }
    binding.bindToPitchBend(midi.channel ?? 0);
  } else if (midi.kind === "note") {
    binding.bindToNote(midi.channel ?? 0, midi.number);
  }
}
