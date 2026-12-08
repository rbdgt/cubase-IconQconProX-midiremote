import { MidiRemoteApi } from "./core";
import { runSimpleSurface } from "./simple";
import { SimpleSurfaceDefinition } from "/surfaces/types";

/**
 * Entry point used by the generated per-surface bundles. Dispatches to the appropriate engine.
 * (The full MCU engine still runs from `src/index.ts`; more engines can be added here.)
 */
export function runSurface(api: MidiRemoteApi, definition: SimpleSurfaceDefinition) {
  runSimpleSurface(api, definition);
}

export type { MidiRemoteApi };

