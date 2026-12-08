import { createDevices } from "/devices";
import { makeHostMapping } from "/mapping";
import { bindDevicesToMidi } from "/midi";
import { createGlobalState } from "/state";
import { LifecycleCallbacks, makeTimerUtils } from "/util";
import { deviceConfig } from "/config";
import { MidiRemoteApi } from "./core";

/**
 * The MCU engine. Reproduces the Pro X orchestration (devices → MIDI bindings → host mapping)
 * behind a definition, so `src/index.ts` becomes a thin composition.
 *
 * Transitional (Phase 2): the Pro X still reads the shared `/config` module. Threading the
 * definition's options (config/deviceConfig/detection) through the pipeline — and splitting this
 * into capability modules (channels / controlSection / display / encoders) — is the next step.
 */
export interface McuSurfaceDefinition {
  meta: { vendor: string; device: string };
}

export function runMcuSurface(api: MidiRemoteApi, definition: McuSurfaceDefinition) {
  const driver = api.makeDeviceDriver(definition.meta.vendor, definition.meta.device, "github.com/rbdgt");
  const surface = driver.mSurface;
  const globalState = createGlobalState();
  const page = driver.mMapping.makePage("Default");
  const timerUtils = makeTimerUtils(driver, page, surface);

  // Create devices (MIDI ports + surface elements) for each physical unit.
  const devices = createDevices(driver, surface, globalState, timerUtils);

  const lifecycleCallbacks = new LifecycleCallbacks(driver);
  lifecycleCallbacks.addActivationCallback(() => {
    console.log("Activating cubase-mcu-midiremote v" + SCRIPT_VERSION);
    console.log(
      "A newer version may be available at https://github.com/rbdgt/cubase-mcu-midiremote/releases",
    );
  });

  // Bind surface elements to MIDI (LEDs, faders, encoders, meters, displays).
  const { segmentDisplayManager } = bindDevicesToMidi(
    devices,
    globalState,
    lifecycleCallbacks,
    timerUtils,
  );

  // Map surface elements to host functions.
  makeHostMapping(page, devices, segmentDisplayManager, globalState, lifecycleCallbacks);

  if (deviceConfig.enhanceMapping) {
    deviceConfig.enhanceMapping({
      driver,
      page,
      devices,
      segmentDisplayManager,
      globalState,
      lifecycleCallbacks,
    });
  }
}
