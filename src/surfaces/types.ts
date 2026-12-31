import type { MidiPortPair } from "/midi/MidiPortPair";
import type { GlobalState } from "/state";

/**
 * The shared vocabulary for authoring MIDI Remote surfaces with the surface factory.
 *
 * A *surface definition* is a single file that describes the hardware (its input/output port
 * names and its controls) and how those controls map to Cubase. The build system compiles each
 * definition into its own MIDI Remote driver script.
 */

/** How an absolute/relative control-change input is interpreted. */
export type MidiCcMode =
  | "absolute"
  | "relativeSignedBit"
  | "relativeTwosComplement"
  | "relativeBinaryOffset";

/** How a single authored hardware control is wired to incoming/outgoing MIDI. */
export type MidiDescriptor =
  | { kind: "cc"; number: number; channel?: number; mode?: MidiCcMode; output?: boolean }
  | { kind: "note"; number: number; channel?: number }
  | { kind: "pitchBend"; channel?: number; output?: boolean };

/** Internal marker property used to identify authored elements when walking a surface tree. */
export const AUTHORED_ELEMENT = "__midiRemoteAuthoredElement";

/**
 * A hardware control plus the MIDI binding that drives it. Created by the `kit` factories
 * (`knob`, `fader`, `button`, `lamp`, `jogWheel`).
 */
export interface AuthoredElement<E = any> {
  __midiRemoteAuthoredElement?: true;
  element: E;
  midi: MidiDescriptor;
}

/** How detected MIDI port names are compared against the expected names. */
export type DetectionMatch = "equals" | "contains" | "startsWith" | "endsWith";

/**
 * Host platform a detection unit is restricted to (MIDI Remote API 1.3
 * `MR_DetectionUnitPlatformFilter`). Requires Cubase / Nuendo 16.
 */
export type DetectionPlatform = "windows" | "macos" | "notWindows" | "notMacos";

/** The port-name detection rule for a surface. */
export interface DetectionSpec {
  /** Expected input port name (or fragment). */
  input: string;
  /** Expected output port name. Defaults to `input`. */
  output?: string;
  /** Comparison mode. Defaults to `"contains"`. */
  match?: DetectionMatch;
  /**
   * Additional input port name fragments accepted as alternatives. Each fragment gets its own
   * detection unit (the host ORs detection units), so a surface keeps working when the hardware is
   * plugged into different MIDI interfaces (e.g. a dedicated port vs. a MIDI-to-USB adapter).
   */
  alternatives?: string[];
  /**
   * Detect the input port only, without an output port requirement (API: `detectSingleInput`).
   * For input-only hardware such as knob boxes without LED/display feedback.
   */
  inputOnly?: boolean;
  /**
   * Restrict detection to a host platform. Applied per detection unit (API 1.3+), so for
   * multi-unit surfaces the main unit's platform applies to every unit's port pair.
   */
  platform?: DetectionPlatform;
}

/** Everything a surface's `map()` callback receives. */
export interface SurfaceMapContext<E = any> {
  driver: MR_DeviceDriver;
  page: MR_FactoryMappingPage;
  ports: MidiPortPair;
  globalState: GlobalState;
  elements: E;
}

/**
 * The shape every `src/surfaces/<slug>/definition.ts` file default-exports.
 */
export interface SimpleSurfaceDefinition<E = any> {
  meta: { vendor: string; device: string };
  /** Engine discriminator. Omitted or `"simple"` selects the simple surface engine. */
  engine?: "simple";
  detection: DetectionSpec;
  /** Creates the surface elements. Return any structure of authored elements. */
  surface: (surface: MR_DeviceSurface) => E;
  /** Binds the created elements to Cubase host functions. */
  map: (context: SurfaceMapContext<E>) => void;
}

/** Identity helper that gives editor type-checking to a surface definition. */
export function defineSurface<E>(definition: SimpleSurfaceDefinition<E>): SimpleSurfaceDefinition<E> {
  return definition;
}
