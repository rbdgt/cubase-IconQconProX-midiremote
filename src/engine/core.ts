import { MidiPortPair } from "/midi/MidiPortPair";
import { createGlobalState, GlobalState } from "/state";
import type { DetectionPlatform, DetectionSpec } from "/surfaces/types";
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

/**
 * Restricts a detection unit to a host platform (MIDI Remote API 1.3). Applies to every port pair
 * registered on the unit, which is why multi-unit surfaces only set it once.
 */
export function applyPlatformFilter(unit: MR_DeviceDetectionUnit, platform: DetectionPlatform) {
  switch (platform) {
    case "macos":
      unit.mPlatformFilter.expectPlatformMacOS();
      break;
    case "notMacos":
      unit.mPlatformFilter.expectPlatformNotMacOS();
      break;
    case "windows":
      unit.mPlatformFilter.expectPlatformWindows();
      break;
    case "notWindows":
      unit.mPlatformFilter.expectPlatformNotWindows();
      break;
  }
}

/**
 * Applies a surface's port-name matching rules to one detected port pair. `inputName` overrides the
 * input fragment for alternative-port detection units (the output fragment follows it unless
 * `detection.output` is set explicitly).
 */
export function applyPortPairDetection(
  portPair: MR_DetectionPortPair,
  detection: DetectionSpec,
  inputName = detection.input,
) {
  const outputName = detection.output ?? inputName;
  switch (detection.match ?? "contains") {
    case "equals":
      portPair.expectInputNameEquals(inputName).expectOutputNameEquals(outputName);
      break;
    case "startsWith":
      portPair.expectInputNameStartsWith(inputName).expectOutputNameStartsWith(outputName);
      break;
    case "endsWith":
      portPair.expectInputNameEndsWith(inputName).expectOutputNameEndsWith(outputName);
      break;
    case "contains":
    default:
      portPair.expectInputNameContains(inputName).expectOutputNameContains(outputName);
      break;
  }
}

/** Applies the input-name matching rules to a single-input detection entry (input-only surfaces). */
export function applySingleInputDetection(
  input: MR_DetectionSingleInput,
  detection: DetectionSpec,
  inputName = detection.input,
) {
  switch (detection.match ?? "contains") {
    case "equals":
      input.expectInputNameEquals(inputName);
      break;
    case "startsWith":
      input.expectInputNameStartsWith(inputName);
      break;
    case "endsWith":
      input.expectInputNameEndsWith(inputName);
      break;
    case "contains":
    default:
      input.expectInputNameContains(inputName);
      break;
  }
}

/**
 * Configures the detection units with the surface's port-name matching rules. `detection.input` and
 * each entry of `detection.alternatives` get their own detection unit (the host ORs units).
 * `detection.inputOnly` detects the input port alone (no output port; hardware without feedback).
 */
export function applyDetection(driver: MR_DeviceDriver, ports: MidiPortPair, detection: DetectionSpec) {
  const fragments = [detection.input].concat(detection.alternatives ?? []);
  for (const fragment of fragments) {
    const unit = driver.makeDetectionUnit();
    if (detection.platform) {
      applyPlatformFilter(unit, detection.platform);
    }
    if (detection.inputOnly) {
      applySingleInputDetection(unit.detectSingleInput(ports.input), detection, fragment);
    } else {
      applyPortPairDetection(unit.detectPortPair(ports.input, ports.output), detection, fragment);
    }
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
