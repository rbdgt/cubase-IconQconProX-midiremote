import { bindElement, isAuthoredElement } from "/midi/bindings";
import { AuthoredElement, SimpleSurfaceDefinition } from "/surfaces/types";
import { createSurfaceRuntime, MidiRemoteApi } from "./core";

function forEachAuthored(value: any, callback: (authored: AuthoredElement) => void) {
  if (isAuthoredElement(value)) {
    callback(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      forEachAuthored(item, callback);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) {
      forEachAuthored(value[key], callback);
    }
  }
}

/**
 * Runs a `simple` surface definition: sets up the runtime, builds the surface elements, binds them
 * to MIDI and applies the definition's host mapping.
 */
export function runSimpleSurface(api: MidiRemoteApi, definition: SimpleSurfaceDefinition) {
  const { vendor, device } = definition.meta;

  const runtime = createSurfaceRuntime(api, definition.meta, definition.detection);

  const elements = definition.surface(runtime.surface);
  forEachAuthored(elements, (authored) => bindElement(authored, runtime.ports));

  definition.map({
    driver: runtime.driver,
    page: runtime.page,
    ports: runtime.ports,
    globalState: runtime.globalState,
    elements,
  });

  runtime.lifecycleCallbacks.addActivationCallback(() => {
    console.log(`[surface-factory] Activated ${vendor} ${device}`);
  });
}

export type { MidiRemoteApi };

