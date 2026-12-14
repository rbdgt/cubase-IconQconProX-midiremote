import { ExtenderDevice } from "./ExtenderDevice";
import { MainDevice } from "./MainDevice";
import { applyPlatformFilter, applyPortPairDetection } from "/engine/core";
import type { McuDetectionSpecs, McuSurfaceOptions } from "/engine/mcu/options";
import { GlobalState } from "/state";
import { TimerUtils } from "/util";

export { Device } from "./Device";
export { ExtenderDevice } from "./ExtenderDevice";
export { MainDevice } from "./MainDevice";

/** Each physical unit owns eight mixer channels. */
const channelsPerDevice = 8;

/**
 * This function creates the actual software objects for your QCon Pro X hardware and registers
 * their MIDI port pairs with the detection unit.
 */
export function createDevices(
  driver: MR_DeviceDriver,
  surface: MR_DeviceSurface,
  globalState: GlobalState,
  timerUtils: TimerUtils,
  detection: McuDetectionSpecs,
  options: McuSurfaceOptions,
): Array<MainDevice | ExtenderDevice> {
  let nextDeviceXPosition = 0;

  // 1. Create the device objects, one per configured physical unit.
  const devices = options.devices.map((deviceType, deviceIndex) => {
    const portIndex = deviceIndex + 1; // Start port index at 1 for better readability in MIDI monitoring tools
    const device = new (deviceType === "main" ? MainDevice : ExtenderDevice)(
      driver,
      surface,
      globalState,
      timerUtils,
      deviceIndex * channelsPerDevice,
      nextDeviceXPosition,
      portIndex,
      options,
    ) as MainDevice | ExtenderDevice;

    nextDeviceXPosition += device.surfaceWidth;
    return device;
  });

  // 2. Port detection: a single unit covers every physical device, so the (API 1.3) platform
  //    filter is set once, while the name expectations differ per unit.
  const detectionUnit = driver.makeDetectionUnit();
  if (detection.main.platform) {
    applyPlatformFilter(detectionUnit, detection.main.platform);
  }

  let nextExtenderId = 1; // Start extender numbering at 1
  for (const device of devices) {
    const portPair = detectionUnit.detectPortPair(device.ports.input, device.ports.output);

    if (device instanceof MainDevice) {
      applyPortPairDetection(portPair, detection.main);
    } else {
      applyPortPairDetection(portPair, detection.extender(nextExtenderId));
      nextExtenderId++;
    }
  }

  return devices;
}
