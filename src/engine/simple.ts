import { MidiPortPair } from "/midi/MidiPortPair";
import { bindElement, isAuthoredElement } from "/midi/bindings";
import { createGlobalState } from "/state";
import { AuthoredElement, DetectionSpec, SimpleSurfaceDefinition } from "/surfaces/types";
import { LifecycleCallbacks, makeTimerUtils } from "/util";

/** The subset of the MIDI Remote API entry object the engine needs. */
export interface MidiRemoteApi {
  makeDeviceDriver(vendor: string, device: string, createdBy: string): MR_DeviceDriver;
}

function applyDetection(driver: MR_DeviceDriver, ports: MidiPortPair, detection: DetectionSpec) {
  const outputName = detection.output ?? detection.input;
  const portPair = driver.makeDetectionUnit().detectPortPair(ports.input, ports.output);
  switch (detection.match ?? "contains") {
    case "equals":
      portPair
        .expectInputNameEquals(detection.input)
        .expectOutputNameEquals(outputName);
      break;
    case "startsWith":
      portPair
        .expectInputNameStartsWith(detection.input)
        .expectOutputNameStartsWith(outputName);
      break;
    case "endsWith":
      portPair
        .expectInputNameEndsWith(detection.input)
        .expectOutputNameEndsWith(outputName);
      break;
    case "contains":
    default:
      portPair
        .expectInputNameContains(detection.input)
        .expectOutputNameContains(outputName);
      break;
  }
}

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
 * Runs a `simple` surface definition: sets up the driver, ports, detection, surface elements,
 * MIDI bindings and host mapping.
 */
export function runSimpleSurface(api: MidiRemoteApi, definition: SimpleSurfaceDefinition) {
  const { vendor, device } = definition.meta;

  const driver = api.makeDeviceDriver(vendor, device, "github.com/rbdgt");
  const surface = driver.mSurface;
  const page = driver.mMapping.makePage("Default");
  const globalState = createGlobalState();
  const timerUtils = makeTimerUtils(driver, page, surface);
  const lifecycleCallbacks = new LifecycleCallbacks(driver);

  const ports = new MidiPortPair(driver, false, 1);
  applyDetection(driver, ports, definition.detection);

  const elements = definition.surface(surface);
  forEachAuthored(elements, (authored) => bindElement(authored, ports));

  definition.map({ driver, page, ports, globalState, elements });

  lifecycleCallbacks.addActivationCallback(() => {
    console.log(`[surface-factory] Activated ${vendor} ${device}`);
  });
}
