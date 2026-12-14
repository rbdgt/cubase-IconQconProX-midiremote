import { McuSurfaceDefinition, runMcuSurface } from "./mcu";
import { MidiRemoteApi } from "./core";
import { runSimpleSurface } from "./simple";
import { SimpleSurfaceDefinition } from "/surfaces/types";

/** Any definition a bundle entry can run; the `engine` property selects the implementation. */
export type SurfaceDefinition = SimpleSurfaceDefinition | McuSurfaceDefinition;

/**
 * Entry point used by the generated per-surface bundles. Dispatches to the engine the definition
 * declares: `"mcu"` runs the MCU engine (Pro X and friends), anything else the simple engine.
 */
export function runSurface(api: MidiRemoteApi, definition: SurfaceDefinition) {
  if (definition.engine === "mcu") {
    runMcuSurface(api, definition);
    return;
  }

  runSimpleSurface(api, definition);
}

export type { MidiRemoteApi };

