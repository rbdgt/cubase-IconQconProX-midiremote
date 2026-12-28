#!/usr/bin/env node
/**
 * Offline verification of the built Pro X bundle — no hardware and no Cubase needed.
 *
 * The emitted bundle is loaded into a Node `vm` context whose `midiremote_api_v1` dependency is a
 * mock of the Cubase MIDI Remote API. Running the bundle therefore exercises the whole MCU engine
 * (device creation, MIDI bindings, host mapping) against the mock, which records every binding,
 * sub page, host call and outgoing MIDI message. The assertions below pin the invariants the
 * bug-log triage relies on — in particular the fixes that cannot be checked without Cubase:
 *
 *   - driver identity + port auto-detection (main unit, extender 1)
 *   - S2: no fader-touch binding to `Mixer > Meters: Reset` any more
 *   - S3: main VU meters L/R bound to distinct per-channel meter host values
 *   - S6: main channel taken from the dedicated "Stereo Out" output-channel zone
 *   - C4: meter clamp honours `maximumMeterValue` (0xd -> highest segment 0xc), driven by calling
 *         the meter callback with known host values
 *   - S1: Channel Left/Right keep the unscoped bank-shift actions and only override them on
 *         non-Shift encoder sub pages (`mapChannelButtonsToParameterPageNavigation`)
 *
 * Usage:
 *   npm run build
 *   npm run verify                                  # Pro X bundle in ./dist
 *   node scripts/verify-bundle.mjs <path/to/bundle.js>
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { createMockApi } from "./mock-midi-remote-api.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const bundlePath = resolve(
  projectRoot,
  process.argv[2] ?? "dist/icon/qcon-pro-x/icon_qcon-pro-x.js",
);

if (!existsSync(bundlePath)) {
  console.error(`[verify] Bundle not found: ${bundlePath}\n         Run "npm run build" first.`);
  process.exit(1);
}

const nodeRequire = createRequire(import.meta.url);


// ---------------------------------------------------------------------------------------------
// Load the bundle against the mock API
// ---------------------------------------------------------------------------------------------
const mock = createMockApi();
const code = readFileSync(bundlePath, "utf8");

const fakeRequire = (id) => {
  if (id === "midiremote_api_v1") return mock.module;
  return nodeRequire(id);
};

const sandbox = {
  require: fakeRequire,
  module: { exports: {} },
  exports: {},
  console,
  performance,
  __filename: bundlePath,
  __dirname: dirname(bundlePath),
};

console.log(`[verify] ${bundlePath}`);
try {
  mock.state.loading = true;
  vm.runInContext(code, vm.createContext(sandbox), { filename: bundlePath });
} catch (error) {
  console.error("[verify] The bundle threw while building its mapping:");
  console.error(error);
  process.exit(1);
} finally {
  mock.state.loading = false;
}

// ---------------------------------------------------------------------------------------------
// Assertions
// ---------------------------------------------------------------------------------------------
const { state } = mock;
const failures = [];
let passed = 0;

const check = (condition, message) => {
  if (condition) {
    passed++;
    console.log(`  ok    ${message}`);
  } else {
    failures.push(message);
    console.log(`  FAIL  ${message}`);
  }
};

const section = (title) => console.log(`\n${title}`);

const hostPath = (value) => {
  if (!value) return "[unknown]";
  return value.__hostPath ?? value.__label ?? "[unknown]";
};

const lastSegment = (path) => path.split(".").slice(-2).join(".");

console.log(
  `  info  ${state.valueBindings.length} value / ${state.commandBindings.length} command / ` +
    `${state.actionBindings.length} action bindings, ${state.subPages.length} sub pages, ` +
    `${state.surfaceValues.length} surface values`,
);

// --- Driver & detection ---------------------------------------------------------------------
section("Driver & detection");
const driver = state.drivers[0];
check(state.drivers.length === 1, `one device driver created (${state.drivers.length})`);
check(
  driver?.vendorName === "iCON" &&
    driver?.deviceName === "QCon Pro X" &&
    driver?.createdBy === "github.com/rbdgt",
  `driver identity: ${driver?.vendorName} / ${driver?.deviceName} / ${driver?.createdBy}`,
);
const detectionSummary = state.detection.map(
  (pair) =>
    `${pair.input.name} [${pair.expectations
      .map(([method, value]) => `${method.replace(/^expect/, "")}(${JSON.stringify(value)})`)
      .join(", ")}]`,
);
check(
  state.detection.length === 2 &&
    state.detection[0].expectations.some(
      ([method, value]) => method === "expectInputNameStartsWith" && value === "iCON QCON Pro XS1",
    ) &&
    state.detection[1].expectations.some(
      ([method, value]) => method === "expectInputNameStartsWith" && value === "iCON QCON Pro X ",
    ),
  `port detection: ${detectionSummary.join(" | ")}`,
);

// --- S2: fader touch must not reset the mixer meters ----------------------------------------
section("S2 - fader touch must not trigger Mixer > Meters: Reset");
const meterResetBindings = state.commandBindings.filter(
  (binding) => binding.category === "Mixer" && binding.command === "Meters: Reset",
);
check(
  meterResetBindings.length === 0,
  `no command binding to "Mixer > Meters: Reset" (${meterResetBindings.length} found)`,
);
const faderTouchedValues = new Set(state.surfaceValues.filter((v) => v.name === "faderTouched"));
const touchedCommandOrActionBindings = [...state.commandBindings, ...state.actionBindings].filter(
  (binding) => faderTouchedValues.has(binding.surfaceValue),
);
check(
  faderTouchedValues.size === 17,
  `16 channel + 1 main fader-touch surface values exist (${faderTouchedValues.size})`,
);
check(
  touchedCommandOrActionBindings.length === 0,
  `no command/action binding on any fader-touch value (${touchedCommandOrActionBindings.length})`,
);

// --- S3/S6: main channel + stereo main VU meters --------------------------------------------
section("S3/S6 - main channel (Stereo Out) and stereo main VU meters");
const mainVuLeft = state.surfaceValues.find((v) => v.name === "Main VU Meter L");
const mainVuRight = state.surfaceValues.find((v) => v.name === "Main VU Meter R");
check(Boolean(mainVuLeft && mainVuRight), "main VU meter surface variables exist");

const bindingsFor = (surfaceValue) => state.valueBindings.filter((b) => b.surfaceValue === surfaceValue);
const leftPath = hostPath(bindingsFor(mainVuLeft)[0]?.hostValue);
const rightPath = hostPath(bindingsFor(mainVuRight)[0]?.hostValue);
const stereoOutChannel =
  'page.mHostAccess.mMixConsole.makeMixerBankZone("Stereo Out")#1' +
  ".includeOutputChannels()#1.makeMixerBankChannel()#1";

check(
  state.hostCalls.includes('page.mHostAccess.mMixConsole.makeMixerBankZone("Stereo Out")#1'),
  'S6: main channel zone created as makeMixerBankZone("Stereo Out")',
);
check(
  leftPath.startsWith(`${stereoOutChannel}.mValue.`) &&
    rightPath.startsWith(`${stereoOutChannel}.mValue.`),
  "S6: both main VU bindings target the Stereo Out output-channel zone",
);
check(
  /\.getVUChannelMeterByChannelIndex\(0\)#\d+$/.test(leftPath) &&
    /\.getVUChannelMeterByChannelIndex\(1\)#\d+$/.test(rightPath),
  `S3: main VU L/R use per-channel meters (L ${leftPath.split(".mValue.").pop()}, R ${rightPath
    .split(".mValue.")
    .pop()})`,
);
check(leftPath !== rightPath, "S3: main VU L and R use distinct host values");
const mainVolumeBinding = state.valueBindings.find(
  (binding) => hostPath(binding.hostValue) === `${stereoOutChannel}.mValue.mVolume`,
);
check(
  Boolean(mainVolumeBinding),
  "S6: main fader is bound to the Stereo Out channel volume",
);
const mainPeakBinding = state.valueBindings.find(
  (binding) => hostPath(binding.hostValue) === `${stereoOutChannel}.mValue.mVUMeterPeak`,
);
check(Boolean(mainPeakBinding), "S6: master peak display is bound to the Stereo Out VU peak");

// --- C4: meter scaling ----------------------------------------------------------------------
section("C4 - meter scaling honours maximumMeterValue");
const referenceMeterLevel = (value) =>
  Math.max(
    0,
    Math.min(
      12, // maximumMeterValue (0xd) - 1, the Pro X default
      Math.ceil((1 + Math.log10(0.1 + 0.9 * (1 + Math.log10(0.1 + 0.9 * value)))) * 12),
    ),
  );
const meterInputs = [0, 0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 1];
const channelVuMeter = state.surfaceValues.find((v) => v.name === "vuMeter");
check(
  typeof channelVuMeter?.mOnProcessValueChange === "function",
  "channel VU meter process-value callback is wired",
);
const sendHostValue = (surfaceValue, hostValue) => {
  state.midiOut.length = 0;
  surfaceValue.mOnProcessValueChange({ __kind: "activeDevice" }, hostValue);
  return state.midiOut.map((entry) => entry.message);
};
const levelOf = (message) => (message ? message[1] & 0x0f : undefined);
const channelLevels = meterInputs.map((hostValue) => {
  const message = sendHostValue(channelVuMeter, hostValue).pop();
  return { hostValue, message };
});
const mismatchingLevels = channelLevels.filter(
  ({ hostValue, message }) =>
    !message || message[0] !== 0xd0 || levelOf(message) !== referenceMeterLevel(hostValue),
);
check(
  mismatchingLevels.length === 0,
  `channel meter bytes match the 12-segment scaling (${channelLevels
    .map(({ hostValue, message }) => `${hostValue}->${levelOf(message)}`)
    .join(", ")})`,
);
check(
  levelOf(channelLevels[channelLevels.length - 1].message) === 12,
  "C4: full-scale input clamps at segment 12 (= maximumMeterValue - 1 for 0xd)",
);
check(
  !/\bMath\.min\(12\b/.test(code),
  "C4: the emitted bundle has no hardcoded Math.min(12, ...) clamp",
);
const mainLeftFull = sendHostValue(mainVuLeft, 1).pop();
const mainRightFull = sendHostValue(mainVuRight, 1).pop();
const hex = (message) => (message ?? []).map((byte) => byte.toString(16)).join(" ");
check(
  mainLeftFull?.[0] === 0xd1 && levelOf(mainLeftFull) === 12,
  `main VU L sends MIDI channel 2, meter 0, level 12 (${hex(mainLeftFull)})`,
);
check(
  mainRightFull?.[0] === 0xd1 && mainRightFull?.[1] === 0x10 + 12,
  `main VU R sends MIDI channel 2, meter 1, level 12 (${hex(mainRightFull)})`,
);

// --- S1: Channel Left/Right bindings --------------------------------------------------------
section("S1 - Channel Left/Right bindings");
const boundNote = (surfaceValue) => {
  const call = surfaceValue.mMidiBinding.calls.find((entry) => entry.method === "bindToNote");
  return call ? call.args[1] : undefined;
};
const channelLeftButton = state.surfaceValues.find((v) => v.kind === "button" && boundNote(v) === 48);
const channelRightButton = state.surfaceValues.find(
  (v) => v.kind === "button" && boundNote(v) === 49,
);
check(
  Boolean(channelLeftButton && channelRightButton),
  "Channel Left/Right buttons identified by their MIDI note bindings (48 / 49)",
);

for (const [side, button, shiftAction] of [
  ["Left", channelLeftButton, "mShiftLeft"],
  ["Right", channelRightButton, "mShiftRight"],
]) {
  const actionBindings = state.actionBindings.filter((b) => b.surfaceValue === button);
  const unscoped = actionBindings.filter((b) => !b.subPage);
  const scoped = actionBindings.filter((b) => b.subPage);
  check(
    unscoped.length === 1 && hostPath(unscoped[0].hostAction).endsWith(`.mAction.${shiftAction}`),
    `S1: Channel ${side} keeps exactly one unscoped bank-shift action (${unscoped
      .map((b) => lastSegment(hostPath(b.hostAction)))
      .join(", ")})`,
  );
  check(
    scoped.length > 0 && scoped.every((b) => !/Shift$/.test(b.subPage.name)),
    `S1: all ${scoped.length} sub-page binding(s) of Channel ${side} live on non-Shift sub pages ` +
      "(mapChannelButtonsToParameterPageNavigation = true)",
  );
  check(
    scoped.some((b) => /mParameterBankZone\.mAction\.m(Prev|Next)Bank$/.test(hostPath(b.hostAction))),
    `S1: Channel ${side} also navigates the focused plug-in's parameter banks on the Plugin sub page`,
  );
}

// --- Encoder speed acceleration -------------------------------------------------------------
section("Encoder speed acceleration");
// Speed-based acceleration (2026-12-28): every encoder needs a shadow `RelativeSignedBitCCHandler`
// bound to its CC 16..23 on both input ports (main unit + extender), otherwise fast turning is not
// accelerated. The jog wheel handler (CC 60) and the absolute UI-scale probe are not counted.
const encoderAccelerationHandlers = state.surfaceValues.filter(
  (v) =>
    v.kind === "custom" &&
    v.mMidiBinding.calls.some((c) => c.method === "setTypeRelativeSignedBit") &&
    v.mMidiBinding.calls.some(
      (c) =>
        c.method === "bindToControlChange" && c.args[0] === 0 && c.args[1] >= 16 && c.args[1] <= 23,
    ),
);
const acceleratedEncoderCCs = encoderAccelerationHandlers
  .map((v) => v.mMidiBinding.calls.find((c) => c.method === "bindToControlChange").args[1])
  .sort((a, b) => a - b);
const expectedEncoderCCs = Array.from({ length: 16 }, (_, index) => 16 + Math.floor(index / 2));
check(
  acceleratedEncoderCCs.length === 16 &&
    acceleratedEncoderCCs.every((cc, index) => cc === expectedEncoderCCs[index]),
  `16 encoder acceleration shadow handlers on CC 16..23 of both input ports ` +
    `(${acceleratedEncoderCCs.length} found)`,
);

// --- Summary --------------------------------------------------------------------------------
console.log("");
if (failures.length === 0) {
  console.log(`[verify] OK - ${passed} checks passed.`);
} else {
  console.error(`[verify] FAILED - ${failures.length} of ${passed + failures.length} checks failed:`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
