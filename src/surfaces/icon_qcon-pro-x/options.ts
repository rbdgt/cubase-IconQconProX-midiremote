import type { McuDetectionSpecs, McuSurfaceOptions } from "/engine/mcu/options";
import { defaultMcuOptions } from "/engine/mcu/options";

/**
 * The Pro X / Pro XS hardware options, shared by the original definition and the v2 definition.
 *
 * These were the `src/config.ts` module (and, before that, the build-time `CONFIGURATION` block).
 * They now live with the surface definition that uses them.
 */

/**
 * Port-name detection: the main unit's ports start with `iCON QCON Pro X `, extender `n`'s ports
 * start with `iCON QCON Pro XS{n}`.
 */
export const proXDetection: McuDetectionSpecs = {
  main: { input: "iCON QCON Pro X ", match: "startsWith" },
  extender: (index) => ({ input: `iCON QCON Pro XS${index}`, match: "startsWith" }),
};

/** The Pro X options as previously configured. */
export const proXOptions: McuSurfaceOptions = { ...defaultMcuOptions };
