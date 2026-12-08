import * as dotenv from "dotenv";
import { defineConfig } from "tsup";
import type { Options } from "tsup";
import prependFile from "prepend-file";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import slugify from "@sindresorhus/slugify";
import { extract, parse } from "jest-docblock";

dotenv.config();

/**
 * Cubase "MIDI Remote/Driver Scripts" root. Each built surface is exported to
 *   <CUBASE_DRIVER_SCRIPTS_PATH>/Local/<vendor>/<device>/<vendor>_<device>.js
 * If unset, scripts are only built into ./dist (no export).
 */
const CUBASE_DRIVER_SCRIPTS_PATH = process.env.CUBASE_DRIVER_SCRIPTS_PATH ?? "";

/** Optional filter: `ONLY=<vendor>_<device>` builds a single surface. */
const ONLY = process.env.ONLY ?? "";

const SCRIPT_VERSION = "1.11.0";

const common: Partial<Options> = {
  external: ["midiremote_api_v1"],
  target: "es5",
  minify: false,
  // Bundle everything except the Cubase-provided API module.
  noExternal: [/^((?!midiremote_api_v1).)*$/],
};

function exportScript(builtFile: string, vendor: string, device: string) {
  if (!CUBASE_DRIVER_SCRIPTS_PATH) {
    console.warn(
      `[export] CUBASE_DRIVER_SCRIPTS_PATH is not set; skipping export of "${vendor} ${device}". See .env.example.`,
    );
    return;
  }
  const vendorFolder = slugify(vendor, { decamelize: false });
  const deviceFolder = slugify(device, { decamelize: false });
  const destinationDir = join(CUBASE_DRIVER_SCRIPTS_PATH, "Local", vendorFolder, deviceFolder);
  try {
    mkdirSync(destinationDir, { recursive: true });
    const destination = join(destinationDir, `${vendorFolder}_${deviceFolder}.js`);
    copyFileSync(builtFile, destination);
    console.log(`[export] ${vendor} ${device} -> ${destination}`);
  } catch (error) {
    console.error(`[export] Failed to export "${vendor} ${device}":`, error);
  }
}

interface DiscoveredSurface {
  vendor: string;
  device: string;
  type: string;
  isExample: boolean;
  definitionPath: string;
}

function discoverSurfaces(): DiscoveredSurface[] {
  const surfacesDir = resolve("src/surfaces");
  if (!existsSync(surfacesDir)) {
    return [];
  }

  const surfaces: DiscoveredSurface[] = [];
  for (const entry of readdirSync(surfacesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const definitionPath = join(surfacesDir, entry.name, "definition.ts");
    if (!existsSync(definitionPath)) {
      continue;
    }
    const docblock = parse(extract(readFileSync(definitionPath, "utf-8"))) as {
      vendor?: string;
      device?: string;
      type?: string;
      example?: string | boolean;
    };
    if (!docblock.vendor || !docblock.device) {
      console.warn(`[discover] Skipping ${definitionPath}: missing @vendor/@device docblock.`);
      continue;
    }
    surfaces.push({
      vendor: docblock.vendor,
      device: docblock.device,
      type: docblock.type ?? "simple",
      isExample: String(docblock.example) === "true",
      definitionPath,
    });
  }
  return surfaces;
}

// ---------------------------------------------------------------------------------------------
// Pro X (the existing full MCU script): kept as its own legacy entry so its output is unchanged.
// ---------------------------------------------------------------------------------------------
const cubaseScriptConfig = readFileSync("src/config.ts", { encoding: "utf-8" }).split("// BEGIN JS")[1];

const proxConfig: Options = {
  ...common,
  entry: { icon_qcon_pro_x: "src/index.ts" },
  outDir: "dist/icon/qcon-pro-x",
  clean: true,
  define: {
    SCRIPT_VERSION: JSON.stringify(SCRIPT_VERSION),
    DEVICE_NAME: `"QCon Pro X"`,
    VENDOR_NAME: `"iCON"`,
  },
  onSuccess: async () => {
    const builtFile = "dist/icon/qcon-pro-x/icon_qcon_pro_x.js";
    await prependFile(builtFile, cubaseScriptConfig);
    exportScript(builtFile, "iCON", "QCon Pro X");
  },
};

// ---------------------------------------------------------------------------------------------
// Generic surfaces: one build per src/surfaces/<slug>/definition.ts.
// ---------------------------------------------------------------------------------------------
function makeSurfaceConfig(surface: DiscoveredSurface): Options {
  const vendorFolder = slugify(surface.vendor, { decamelize: false });
  const deviceFolder = slugify(surface.device, { decamelize: false });
  const fileName = `${vendorFolder}_${deviceFolder}`;
  const outDir = `dist/${vendorFolder}/${deviceFolder}`;
  const builtFile = `${outDir}/${fileName}.js`;

  return {
    ...common,
    entry: { [fileName]: "src/entry.ts" },
    outDir,
    clean: true,
    define: {
      SCRIPT_VERSION: JSON.stringify(SCRIPT_VERSION),
      DEVICE_NAME: JSON.stringify(surface.device),
      VENDOR_NAME: JSON.stringify(surface.vendor),
    },
    esbuildPlugins: [
      {
        name: "current-device",
        setup(build) {
          build.onResolve({ filter: /^current-device$/ }, () => ({ path: surface.definitionPath }));
        },
      },
    ],
    onSuccess: async () => {
      if (surface.isExample) {
        console.log(`[export] "${surface.vendor} ${surface.device}" is an example; skipping export.`);
        return;
      }
      exportScript(builtFile, surface.vendor, surface.device);
    },
  };
}

const discovered = discoverSurfaces();
const matching = discovered.filter((surface) => {
  if (!ONLY) {
    return true;
  }
  const vendorFolder = slugify(surface.vendor, { decamelize: false });
  const deviceFolder = slugify(surface.device, { decamelize: false });
  return ONLY === deviceFolder || ONLY === `${vendorFolder}_${deviceFolder}`;
});

// Only `simple` surfaces are built from the generic entry. `mcu` surfaces (the Pro X) are composed
// through src/index.ts for now; they become generic builds once the MCU engine is fully wired.
const simpleBuilds = matching
  .filter((surface) => surface.type === "simple")
  .map(makeSurfaceConfig);

export default defineConfig(ONLY ? simpleBuilds : [proxConfig, ...simpleBuilds]);