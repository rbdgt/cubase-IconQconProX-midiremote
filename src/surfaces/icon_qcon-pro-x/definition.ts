/**
 * @vendor iCON
 * @device QCon Pro X
 * @type mcu
 */

import type { McuSurfaceDefinition } from "/engine/mcu";
import { proXDetection, proXOptions } from "/surfaces/icon_qcon-pro-x/options";

/**
 * The Pro X definition (MCU engine + options instead of the old global config and the prepended
 * `CONFIGURATION` block).
 *
 * It declares the original device identity `iCON QCon Pro X`. During the migration the definition
 * was built as `iCON QCon Pro X v2` so it could be installed next to the frozen pre-migration
 * script; since the hardware validation passed (2026-12-14) that script is gone and this one owns
 * the `iCON QCon Pro X` identity.
 */
const definition: McuSurfaceDefinition = {
  meta: { vendor: "iCON", device: "QCon Pro X" },
  engine: "mcu",
  detection: proXDetection,
  options: proXOptions,
};

export default definition;
