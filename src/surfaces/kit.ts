import { JogWheel } from "/decorators/surface-elements/JogWheel";
import { Lamp } from "/decorators/surface-elements/Lamp";
import { LedButton } from "/decorators/surface-elements/LedButton";
import { AUTHORED_ELEMENT, AuthoredElement, MidiDescriptor } from "./types";

/**
 * Small factories for describing hardware controls. Each returns an `AuthoredElement` — the
 * created surface element plus the MIDI binding the engine should apply to it.
 */

export interface Position {
  x: number;
  y: number;
}

export interface Dimensions {
  w?: number;
  h?: number;
  /** Convenience for square controls (sets both `w` and `h`). */
  size?: number;
}

function author<E extends object>(element: E, midi: MidiDescriptor): AuthoredElement<E> {
  return { [AUTHORED_ELEMENT]: true, element, midi };
}

/** A rotary control, bound to an absolute or relative CC. */
export function knob(
  surface: MR_DeviceSurface,
  options: Position & Dimensions & { midi: MidiDescriptor },
): AuthoredElement<MR_Knob> {
  const w = options.w ?? options.size ?? 2;
  const h = options.h ?? options.size ?? 2;
  return author(surface.makeKnob(options.x, options.y, w, h), options.midi);
}

/** A (motorized) fader, bound to pitch bend or a CC. */
export function fader(
  surface: MR_DeviceSurface,
  options: Position & { w?: number; h?: number; midi: MidiDescriptor },
): AuthoredElement<MR_Fader> {
  return author(surface.makeFader(options.x, options.y, options.w ?? 2, options.h ?? 10), options.midi);
}

/** A (LED) button, bound to a note. */
export function button(
  surface: MR_DeviceSurface,
  options: Position & { w?: number; h?: number; isChannelButton?: boolean; midi: MidiDescriptor },
): AuthoredElement<LedButton> {
  const ledButton = new LedButton(surface, {
    position: [options.x, options.y, options.w ?? 2, options.h ?? 2],
    isChannelButton: options.isChannelButton,
  });
  return author(ledButton, options.midi);
}

/** A lamp/LED indicator driven by the host, bound to an output note. */
export function lamp(
  surface: MR_DeviceSurface,
  options: Position & { w?: number; h?: number; midi: MidiDescriptor },
): AuthoredElement<Lamp> {
  const lampElement = new Lamp(surface, {
    position: [options.x, options.y, options.w ?? 1, options.h ?? 1],
  });
  return author(lampElement, options.midi);
}

/** A jog wheel, bound to a CC. */
export function jogWheel(
  surface: MR_DeviceSurface,
  options: Position & { w?: number; h?: number; midi: MidiDescriptor },
): AuthoredElement<JogWheel> {
  const jog = new JogWheel(surface, options.x, options.y, options.w ?? 4, options.h ?? 4);
  return author(jog, options.midi);
}

/** Creates an array of `count` items using `factory(index)`. */
export function range<E>(count: number, factory: (index: number) => E): E[] {
  const items: E[] = [];
  for (let index = 0; index < count; index++) {
    items.push(factory(index));
  }
  return items;
}
