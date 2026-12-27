#!/usr/bin/env node
/**
 * Offline smoke check for built surface bundles — no hardware and no Cubase needed.
 *
 * Loads every built bundle (default: every `*.js` under `./dist`, or the paths given on the
 * command line) into a Node `vm` context whose `midiremote_api_v1` dependency is the recording
 * mock from `mock-midi-remote-api.mjs` — the same mock the Pro X assertions in `verify-bundle.mjs`
 * use. Prints what each bundle built (driver identity, port detection, binding counts) and fails
 * when a bundle throws while building its mapping, creates no device driver, sets up no port
 * detection, or binds nothing.
 *
 * Unlike `npm run verify` (which asserts Pro X-specific invariants), this makes no assumptions
 * about the surface — it is the generic check for new `src/surfaces/<slug>/definition.ts` surfaces.
 *
 * Usage:
 *   npm run build
 *   npm run smoke                                  # every bundle in ./dist
 *   node scripts/smoke-bundles.mjs <bundle.js> [...]
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { createMockApi } from "./mock-midi-remote-api.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const nodeRequire = createRequire(import.meta.url);

/** Recursively collects `*.js` files under `directory`. */
function collectBundles(directory, collected = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      collectBundles(fullPath, collected);
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      collected.push(fullPath);
    }
  }
  return collected;
}

/** Loads a bundle against a fresh mock API and returns the recorded state, logs and error. */
function loadBundle(bundlePath) {
  const mock = createMockApi();
  const code = readFileSync(bundlePath, "utf8");
  const logs = [];
  const capture = (...args) => logs.push(args.join(" "));
  const sandbox = {
    require: (id) => (id === "midiremote_api_v1" ? mock.module : nodeRequire(id)),
    module: { exports: {} },
    exports: {},
    console: { log: capture, warn: capture, error: capture },
    performance,
    __filename: bundlePath,
    __dirname: dirname(bundlePath),
  };
  let error = null;
  try {
    mock.state.loading = true;
    vm.runInContext(code, vm.createContext(sandbox), { filename: bundlePath });
  } catch (caught) {
    error = caught;
  } finally {
    mock.state.loading = false;
  }
  return { state: mock.state, logs, error };
}

const requested = process.argv.slice(2).map((argument) => resolve(argument));
const distDirectory = resolve(projectRoot, "dist");
const bundles =
  requested.length > 0
    ? requested
    : existsSync(distDirectory)
      ? collectBundles(distDirectory).sort()
      : [];

if (bundles.length === 0) {
  console.error('[smoke] No bundles found. Run "npm run build" first.');
  process.exit(1);
}

let failed = 0;

for (const bundlePath of bundles) {
  const { state, logs, error } = loadBundle(bundlePath);
  const relativePath = relative(projectRoot, bundlePath).replace(/\\/g, "/");
  const driver = state.drivers[0];

  const problems = [];
  if (error) {
    problems.push(`threw while building its mapping: ${error.message ?? error}`);
  }
  if (!driver) {
    problems.push("no device driver created");
  }
  if (state.detection.length === 0) {
    problems.push("no port detection set up");
  }
  if (
    state.valueBindings.length === 0 &&
    state.commandBindings.length === 0 &&
    state.actionBindings.length === 0
  ) {
    problems.push("no host binding (value / command / action)");
  }

  if (problems.length > 0) {
    failed++;
    console.log(`\n[smoke] FAIL ${relativePath}`);
    for (const problem of problems) {
      console.log(`  FAIL  ${problem}`);
    }
    continue;
  }

  const detection = state.detection
    .map(
      (pair) =>
        `[${pair.expectations
          .map(([method, value]) => `${method.replace(/^expect/, "")}(${JSON.stringify(value)})`)
          .join(", ")}]`,
    )
    .join(" | ");
  console.log(`\n[smoke] ok   ${relativePath}`);
  console.log(
    `  ${driver.vendorName} / ${driver.deviceName} - ${state.valueBindings.length} value / ` +
      `${state.commandBindings.length} command / ${state.actionBindings.length} action bindings, ` +
      `${state.subPages.length} sub pages, ${state.surfaceValues.length} surface values` +
      (logs.length > 0 ? `, ${logs.length} load log line(s)` : ""),
  );
  console.log(`  detection: ${detection || "(none)"}`);
}

if (failed > 0) {
  console.error(`\n[smoke] FAILED - ${failed} of ${bundles.length} bundle(s) failed.`);
  process.exit(1);
}

console.log(`\n[smoke] OK - ${bundles.length} bundle(s) passed.`);
