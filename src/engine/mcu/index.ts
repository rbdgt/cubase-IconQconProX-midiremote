import { ExtenderDevice, MainDevice, createDevices } from "/devices";
import { makeHostMapping } from "/mapping";
import { bindDevicesToMidi } from "/midi";
import { SegmentDisplayManager } from "/midi/managers/SegmentDisplayManager";
import { createGlobalState, GlobalState } from "/state";
import { LifecycleCallbacks, makeTimerUtils } from "/util";
import { MidiRemoteApi } from "../core";
import type { McuDetectionSpecs, McuSurfaceOptions } from "./options";

/**
 * The MCU engine: reproduces the Pro X orchestration (devices → MIDI bindings → host mapping)
 * behind a definition, so the bundle entry becomes a thin composition.
 *
 * Everything device-specific comes from the definition: the device identity (`meta`), how the
 * units are detected (`detection`), and the user-facing options (`options`, formerly the global
 * `src/config.ts` module).
 */

/** Everything the definition's `enhanceMapping` hook receives once the standard mapping is in place. */
export interface McuMappingContext {
  driver: MR_DeviceDriver;
  page: MR_FactoryMappingPage;
  devices: Array<MainDevice | ExtenderDevice>;
  segmentDisplayManager: SegmentDisplayManager;
  globalState: GlobalState;
  lifecycleCallbacks: LifecycleCallbacks;
}

export interface McuSurfaceDefinition {
  meta: { vendor: string; device: string };
  engine: "mcu";
  detection: McuDetectionSpecs;
  options: McuSurfaceOptions;
  /** Optional surface-specific host mappings applied after the standard ones. */
  enhanceMapping?: (context: McuMappingContext) => void;
}

export function runMcuSurface(api: MidiRemoteApi, definition: McuSurfaceDefinition) {
  const options = definition.options;

  const driver = api.makeDeviceDriver(definition.meta.vendor, definition.meta.device, "github.com/rbdgt");
  const surface = driver.mSurface;
  const globalState = createGlobalState(options.flipDisplayRowsByDefault);
  const page = driver.mMapping.makePage("Default");
  const timerUtils = makeTimerUtils(driver, page, surface);

  // Create devices (MIDI ports + surface elements) for each physical unit.
  const devices = createDevices(driver, surface, globalState, timerUtils, definition.detection, options);

  const lifecycleCallbacks = new LifecycleCallbacks(driver);
  lifecycleCallbacks.addActivationCallback(() => {
    console.log("Activating " + VENDOR_NAME + " " + DEVICE_NAME + " v" + SCRIPT_VERSION);
    console.log(
      "A newer version may be available at https://github.com/rbdgt/cubase-IconQconProX-midiremote/releases",
    );
  });

  // Bind surface elements to MIDI (LEDs, faders, encoders, meters, displays).
  const { segmentDisplayManager } = bindDevicesToMidi(
    devices,
    globalState,
    lifecycleCallbacks,
    timerUtils,
    options,
  );

  // Map surface elements to host functions.
  makeHostMapping(page, devices, segmentDisplayManager, globalState, lifecycleCallbacks, options, timerUtils);

  if (definition.enhanceMapping) {
    definition.enhanceMapping({
      driver,
      page,
      devices,
      segmentDisplayManager,
      globalState,
      lifecycleCallbacks,
    });
  }
}
