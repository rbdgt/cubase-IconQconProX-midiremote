/**
 * @vendor iCON
 * @device QCon Pro X
 * @type mcu
 */

import type { DeviceConfig, ScriptConfiguration } from "/config";
import { config, deviceConfig } from "/config";

export const meta = { vendor: "iCON", device: "QCon Pro X" };

/**
 * Transitional: the Pro X still sources its options from the shared `/config` module. The next
 * migration step is to move these values *into* this definition (dropping `src/config.ts`, the
 * `CONFIGURATION` prepend and its `@ts-expect-error` workaround) and thread them through the engine.
 */
export { config, deviceConfig };
export type { DeviceConfig, ScriptConfiguration };

export default { meta, engine: "mcu" as const };
