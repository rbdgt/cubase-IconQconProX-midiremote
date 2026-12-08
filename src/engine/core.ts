import { MidiPortPair } from "/midi/MidiPortPair";
import { createGlobalState, GlobalState } from "/state";
import { DetectionSpec } from "/surfaces/types";
import { LifecycleCallbacks, TimerUtils, makeTimerUtils } from "/util";

/**
 * Shared runtime setup for surface engines: driver, ports, detection, page, global state, timers
 * and lifecycle callbacks. Kept device-agnostic so both the simple and (future) MCU engine build on
 * the same foundation.
 */

/** The subset of the MIDI Remote API entry object the engine needs. */
export interface MidiRemoteApi {
  makeDeviceDriver(vendor: string, device: string, createdBy: string): MR_DeviceDriver;
}

export interface DeviceMeta {
  vendor: string;
  device: string;
}

/** Everything a surface engine needs once the runtime is up. */
export interface SurfaceRuntime {
  driver: MR_DeviceDriver;
  surface: MR_DeviceSurface;
  page: MR_FactoryMappingPage;
  ports: MidiPortPair;
  globalState: GlobalState;
  timerUtils: TimerUtils;
  lifecycleCallbacks: LifecycleCallbacks;
}

/** Configures a detection unit with the surface's port-name matching rules. */
export function applyDetection(driver: MR_DeviceDriver, ports: MidiPortPair, detection: DetectionSpec) {
  const outputName = detection.output ?? detection.input;
  const portPair = driver.makeDetectionUnit().detectPortPair(ports.input, ports.output);
  switch (detection.match ?? "contains") {
    case "equals":
      portPair.expectInputNameEquals(detection.input).expectOutputNameEquals(outputName);
      break;
    case "startsWith":
      portPair.expectInputNameStartsWith(detection.input).expectOutputNameStartsWith(outputName);
      break;
    case "endsWith":
      portPair.expectInputNameEndsWith(detection.input).expectOutputNameEndsWith(outputName);
      break;
    case "contains":
    default:
      portPair.expectInputNameContains(detection.input).expectOutputNameContains(outputName);
      break;
  }
}

/**
 * Creates a single-unit runtime (driver, one MIDI port pair, one mapping page, detection).
 * Multi-device (main + extenders) orchestration will extend this foundation in the MCU engine.
 */
export function createSurfaceRuntime(
  api: MidiRemoteApi,
  meta: DeviceMeta,
  detection: DetectionSpec,
): SurfaceRuntime {
  const driver = api.makeDeviceDriver(meta.vendor, meta.device, "github.com/rbdgt");
  const surface = driver.mSurface;
  const page = driver.mMapping.makePage("Default");
  const globalState = createGlobalState();
  const timerUtils = makeTimerUtils(driver, page, surface);
  const lifecycleCallbacks = new LifecycleCallbacks(driver);
  const ports = new MidiPortPair(driver, false, 1);

  applyDetection(driver, ports, detection);

  return { driver, surface, page, ports, globalState, timerUtils, lifecycleCallbacks };
}
