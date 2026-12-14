#!/usr/bin/env node
// Scaffolds a new surface definition under src/surfaces/<vendor>_<device>/definition.ts
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [vendor, device, type = "simple"] = process.argv.slice(2);

if (!vendor || !device) {
  console.error('Usage: npm run new:device -- "Vendor" "Device" [simple|mcu]');
  process.exit(1);
}

if (type !== "simple" && type !== "mcu") {
  console.error(`Unknown surface type "${type}". Use "simple" or "mcu".`);
  process.exit(1);
}

const slug = (value) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

const directory = join("src", "surfaces", `${slug(vendor)}_${slug(device)}`);
const definitionPath = join(directory, "definition.ts");

if (existsSync(definitionPath)) {
  console.error(`Refusing to overwrite existing file: ${definitionPath}`);
  process.exit(1);
}

mkdirSync(directory, { recursive: true });

const simpleTemplate = `/**
 * @vendor ${vendor}
 * @device ${device}
 * @type ${type}
 */

import { bindQuickControls, mapCommands } from "/mapping/presets";
import { button, defineSurface, knob, range } from "/surfaces";

export default defineSurface({
  meta: { vendor: ${JSON.stringify(vendor)}, device: ${JSON.stringify(device)} },
  detection: { input: ${JSON.stringify(device)}, output: ${JSON.stringify(
    device,
  )}, match: "contains" },

  surface(surface) {
    // TODO: describe the hardware controls (positions are arbitrary layout coordinates).
    return {
      knobs: range(4, (index) =>
        knob(surface, {
          x: index * 3,
          y: 2,
          size: 2,
          midi: { kind: "cc", number: 20 + index, mode: "absolute" },
        }),
      ),
      buttons: range(4, (index) =>
        button(surface, { x: index * 3, y: 8, w: 2, h: 2, midi: { kind: "note", number: 40 + index } }),
      ),
    };
  },

  map({ page, elements }) {
    // TODO: map controls to Cubase.
    bindQuickControls(page, elements.knobs);
    mapCommands(page, [
      [elements.buttons[0], "Transport", "Start"],
      [elements.buttons[1], "Transport", "Stop"],
      [elements.buttons[2], "Transport", "Record"],
      [elements.buttons[3], "Transport", "Return to Zero"],
    ]);
  },
});
`;

/**
 * MCU-protocol surfaces (Mackie Control: QCon Pro X / Pro XS style). The engine supplies the whole
 * 8-channel + master-section mapping; the definition only declares identity, port detection and
 * options. See src/surfaces/icon_qcon-pro-x-v2/definition.ts for a real example.
 */
const mcuTemplate = `/**
 * @vendor ${vendor}
 * @device ${device}
 * @type mcu
 */

import type { McuSurfaceDefinition } from "/engine/mcu";
import { defaultMcuOptions } from "/engine/mcu/options";

/**
 * ${vendor} ${device} — driven by the MCU engine.
 */
const definition: McuSurfaceDefinition = {
  meta: { vendor: ${JSON.stringify(vendor)}, device: ${JSON.stringify(device)} },
  engine: "mcu",

  // TODO: match your hardware's MIDI port names (and add \`platform\` if they are OS-specific).
  detection: {
    main: { input: ${JSON.stringify(device)}, match: "contains" },
    // Extender units are numbered 1..n from left to right.
    extender: (index) => ({ input: ${JSON.stringify(device)} + " XS" + index, match: "contains" }),
  },

  // \`defaultMcuOptions\` holds the Pro X defaults — override whatever differs for this hardware.
  // TODO: list the physical units you own, e.g. ["main"] or ["extender", "main"].
  options: { ...defaultMcuOptions, devices: ["main"] },

  // Optional: extra host mappings on top of the standard MCU mapping.
  // enhanceMapping({ page, devices, globalState }) {},
};

export default definition;
`;

const template = type === "mcu" ? mcuTemplate : simpleTemplate;

writeFileSync(definitionPath, template);
console.log(`Created ${definitionPath}`);
console.log("Next: edit the definition, then run `npm run build` (or `npm run dev`).");
