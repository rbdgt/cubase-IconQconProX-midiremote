/**
 * @vendor iCON
 * @device QCon Pro X v2
 * @type mcu
 */

import type { McuSurfaceDefinition } from "/engine/mcu";
import { proXDetection, proXOptions } from "/surfaces/icon_qcon-pro-x/options";

/**
 * The migrated Pro X definition (engine + options instead of the global config and the prepended
 * `CONFIGURATION` block).
 *
 * It deliberately carries a **distinct device name** (`iCON QCon Pro X v2`) so it can be installed
 * next to the original script: Cubase lists both devices, and only one claims the hardware's MIDI
 * ports at a time. Once the v2 has passed `docs/prox-functionality-checklist.md` on hardware, the
 * original script is removed and this one becomes the Pro X.
 */
const definition: McuSurfaceDefinition = {
  meta: { vendor: "iCON", device: "QCon Pro X v2" },
  engine: "mcu",
  detection: proXDetection,
  options: proXOptions,
};

export default definition;
