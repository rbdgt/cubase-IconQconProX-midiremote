import { mDefaults } from "midiremote_api_v1";
import {
  EncoderAssignmentConfig,
  EncoderMappingDependencies,
  EncoderPage,
  EncoderPageConfig,
} from "./EncoderPage";
import { EncoderDisplayMode, LedPushEncoder } from "/decorators/surface-elements/LedPushEncoder";
import type { McuSurfaceOptions, ParameterSlotsLayout } from "/engine/mcu/options";
import { createElements } from "/util";
import {
  buildTrackPageAssignments,
  chunkEncoders,
  emptyEncoderAssignment,
  resolveParameterSlots,
} from "./assignments";

/**
 * Builders for the track-focused encoder views (`areAssignmentsChannelRelated: false`) using the
 * shared "main" layout: 8 parameter slots on the main unit (X) encoders (channel indices 8–15),
 * fixed utility controls (on/off, bypass, edit, …) on the extender (XS) encoders (0–7), and the
 * global banner on the main unit's top screen only. See `assignments.ts` for the
 * `"main"` ↔ `"all"` (16-slot) switch, resolved per view via `resolveParameterSlots`.
 */

const sendSlotsCount = mDefaults.getNumberOfSendSlots();

const invertEncoderValueIfOneOrZero = (context: MR_ActiveDevice, encoder: LedPushEncoder) => {
  const encoderValue = encoder.mEncoderValue.getProcessValue(context);
  if (encoderValue === 0 || encoderValue === 1) {
    encoder.mEncoderValue.setProcessValue(context, 1 - encoderValue);
  }
};

/**
 * Binds the main devices' Channel ◀ ▶ buttons to a plugin parameter bank zone (prev/next bank) —
 * the same paging the Plug-In page uses, without the jog-wheel override.
 */
const bindParameterBankPaging = (
  encoderPage: EncoderPage,
  bankZone: MR_HostPluginParameterBankZone,
  mappingDependencies: EncoderMappingDependencies,
  callbacks?: {
    onPrev?: (context: MR_ActiveDevice) => void;
    onNext?: (context: MR_ActiveDevice) => void;
  },
) => {
  try {
    const { page, mainDevices, options } = mappingDependencies;
    const actions = bankZone.mAction;
    const subPages = encoderPage.subPages;
    for (const device of mainDevices) {
      const channelButtons = device.controlSectionElements.buttons.navigation.channel;
      for (const subPage of options.mapChannelButtonsToParameterPageNavigation
        ? [subPages.default, subPages.flip]
        : [subPages.defaultShift, subPages.flipShift]) {
        const previousBinding = page
          .makeActionBinding(channelButtons.left.mSurfaceValue, actions.mPrevBank)
          .setSubPage(subPage);
        if (callbacks?.onPrev) {
          const onPrev = callbacks.onPrev;
          previousBinding.mOnValueChange = (context, _mapping, value) => {
            if (value) onPrev(context);
          };
        }
        const nextBinding = page
          .makeActionBinding(channelButtons.right.mSurfaceValue, actions.mNextBank)
          .setSubPage(subPage);
        if (callbacks?.onNext) {
          const onNext = callbacks.onNext;
          nextBinding.mOnValueChange = (context, _mapping, value) => {
            if (value) onNext(context);
          };
        }
      }
    }
  } catch (error) {
    console.log("[encoders] bank paging setup failed: " + error);
  }
};

/** Encoder index (0..15) of the first main-unit encoder, from the configured device order. */
const mainDeviceFirstEncoderIndex = (options?: McuSurfaceOptions) => {
  const deviceKinds = options?.devices ?? ["extender", "main"];
  const index = deviceKinds.indexOf("main");
  return (index >= 0 ? index : 1) * 8;
};

/** Toggle encoder assignment for an on/off style parameter (on/off, bypass, edit, …). */
const toggleEncoderAssignment = (parameter: MR_HostValue): EncoderAssignmentConfig => ({
  encoderParameter: parameter,
  displayMode: EncoderDisplayMode.Wrap,
  pushToggleParameter: parameter,
});

/**
 * Creates the XS encoder 8 "TAB" assignment used in the EQ and STRIP views: a push cycles to the
 * next tab of the focused window (Window Zones → Show Next Tab; Shift+push = Show Previous Tab).
 * The scribble strip shows a static "TAB" label with no value popups.
 */
let tabSwitchVariableCounter = 0;
const createTabSwitch = () => {
  let nextTab: ((context: MR_ActiveDevice) => void) | undefined;
  let previousTab: ((context: MR_ActiveDevice) => void) | undefined;
  const assignment: EncoderAssignmentConfig = {
    displayMode: EncoderDisplayMode.SingleDot,
    encoderParameterNameBuilder: () => "TAB",
    onPush: (context) => {
      if (nextTab) {
        nextTab(context);
      }
    },
    onShiftPush: (context) => {
      if (previousTab) {
        previousTab(context);
      }
    },
  };
  const enhance = (encoderPage: EncoderPage, dependencies: EncoderMappingDependencies) => {
    try {
      // NOTE: no Array.prototype.find — Cubase's Duktape engine is ES5 in places.
      let surface = dependencies.mainDevices[0]?.surface;
      for (const device of dependencies.devices) {
        if (device.surface) {
          surface = device.surface;
          break;
        }
      }
      if (!surface) {
        return;
      }
      const id = ++tabSwitchVariableCounter;
      const nextVariable = surface.makeCustomValueVariable("channelSettingsNextTabTrigger" + id);
      const previousVariable = surface.makeCustomValueVariable("channelSettingsPrevTabTrigger" + id);
      dependencies.page.makeCommandBinding(nextVariable, "Window Zones", "Show Next Tab");
      dependencies.page.makeCommandBinding(previousVariable, "Window Zones", "Show Previous Tab");
      console.log("[tab-switch] command bindings armed (#" + id + ")");

      let pulseCounter = 0;
      const pulse = (
        variable: MR_SurfaceCustomValueVariable,
        context: MR_ActiveDevice,
        label: string,
      ) => {
        const pulseId = ++pulseCounter;
        dependencies.timerUtils.setTimeout(
          context,
          "tabSwitch_" + id + "_" + pulseId,
          (timeoutContext) => {
            console.log("[tab-switch] " + label);
            variable.setProcessValue(timeoutContext, 1);
            dependencies.timerUtils.setTimeout(
              timeoutContext,
              "tabSwitchReset_" + id + "_" + pulseId,
              (resetContext) => {
                variable.setProcessValue(resetContext, 0);
              },
              0.075,
            );
          },
          0,
        );
      };
      nextTab = (context) => pulse(nextVariable, context, "Show Next Tab");
      previousTab = (context) => pulse(previousVariable, context, "Show Previous Tab");

      // Static "TAB" label on the XS encoder 8 scribble strip while the page is active (no value
      // popups — the encoder itself is bound to the usual dummy value).
      const deviceKinds = dependencies.options.devices ?? ["extender", "main"];
      const extenderIndex = deviceKinds.indexOf("extender");
      if (extenderIndex >= 0) {
        const textManager = dependencies.channelTextManagers[extenderIndex * 8 + 7];
        if (textManager) {
          const originalOnActivated = encoderPage.onActivated.bind(encoderPage);
          encoderPage.onActivated = (context: MR_ActiveDevice) => {
            originalOnActivated(context);
            textManager.setParameterValueDisplaySuppressed(context, true);
            textManager.setParameterNameBuilder(() => "TAB");
            textManager.onParameterTitleChange(context, "", "");
          };
          const originalOnDeactivated = encoderPage.onDeactivated.bind(encoderPage);
          encoderPage.onDeactivated = (context: MR_ActiveDevice) => {
            originalOnDeactivated(context);
            textManager.setParameterValueDisplaySuppressed(context, false);
            textManager.setParameterNameBuilder(undefined);
            textManager.onParameterTitleChange(context, " ", " ");
          };
        }
      }
    } catch (error) {
      console.log("[tab-switch] setup failed: " + error);
    }
  };
  return { assignment, enhance };
};

/** Pads an extender assignment list to 8 slots (undefined entries stay empty). */
const padExtender = (
  assignments: Array<EncoderAssignmentConfig | undefined>,
): Array<EncoderAssignmentConfig | undefined> => {
  const padded = assignments.slice(0, 8);
  while (padded.length < 8) {
    padded.push(undefined);
  }
  return padded;
};

/**
 * Probes whether the selected track has an instrument plugin via DirectAccess on the instrument
 * plugin slot. Returns undefined when the probe fails (callers keep the page in that case).
 */
const detectInstrumentPlugin = (
  page: MR_FactoryMappingPage,
  mapping: MR_ActiveMapping,
): boolean | undefined => {
  try {
    const da = page.mHostAccess.makeDirectAccess(
      page.mHostAccess.mTrackSelection.mMixerChannel.mInstrumentPluginSlot,
    );
    da.activate(mapping);
    const baseId = da.getBaseObjectID(mapping);
    const params = da.getNumberOfParameters(mapping, baseId);
    const children = da.getNumberOfChildObjects(mapping, baseId);
    const title = String(da.getObjectTitle(mapping, baseId) || "");
    console.log(
      "[instrument-view] instrument slot probe: params=" +
        params +
        " children=" +
        children +
        " title=" +
        JSON.stringify(title),
    );
    return params > 0 || children > 0;
  } catch (error) {
    console.log("[instrument-view] instrument slot probe failed: " + error);
    return undefined;
  }
};

// ---------------------------------------------------------------------------------------------
// Equalizer (EQ group)
// ---------------------------------------------------------------------------------------------

/** Default layout of the Equalizer view (`"main"` = 8 params per page on X; `"all"` = 16 slots). */
const EQ_PARAMETER_SLOTS: ParameterSlotsLayout = "main";

const eqBandAssignments = (
  hostAccess: MR_HostAccess,
  bandIndex: number,
): EncoderAssignmentConfig[] => {
  const mChannelEQ = hostAccess.mTrackSelection.mMixerChannel.mChannelEQ;
  const band = [mChannelEQ.mBand1, mChannelEQ.mBand2, mChannelEQ.mBand3, mChannelEQ.mBand4][
    bandIndex
  ];
  return [
    {
      displayMode: EncoderDisplayMode.SingleDot,
      encoderParameter: band.mFreq,
      encoderParameterDefault: [
        0.2810622751712799, 0.47443774342536926, 0.5877489447593689, 0.889056384563446,
      ][bandIndex],
      pushToggleParameter: band.mOn,
      pushToggleParameterPrefix: "Bnd ",
    },
    {
      displayMode: EncoderDisplayMode.BoostOrCut,
      encoderParameter: band.mGain,
      onPush: (context, encoder) => {
        encoder.mEncoderValue.setProcessValue(
          context,
          1 - encoder.mEncoderValue.getProcessValue(context),
        );
      },
      encoderParameterDefault: 0.5,
    },
    {
      displayMode: EncoderDisplayMode.SingleDot,
      encoderParameter: band.mQ,
      encoderParameterDefault: 0.0833333358168602,
      pushToggleParameter: band.mOn,
      pushToggleParameterPrefix: "Bnd ",
    },
    {
      displayMode: EncoderDisplayMode.SingleDot,
      encoderParameter: band.mFilterType,
      encoderParameterDefault: [0.7142857313156128, 1, 1, 0.7142857313156128][bandIndex],
      pushToggleParameter: band.mOn,
      pushToggleParameterPrefix: "Bnd ",
    },
  ];
};

export const eqPages = (
  hostAccess: MR_HostAccess,
  options?: McuSurfaceOptions,
): EncoderPageConfig[] => {
  const mChannelEQ = hostAccess.mTrackSelection.mMixerChannel.mChannelEQ;
  const bands = [mChannelEQ.mBand1, mChannelEQ.mBand2, mChannelEQ.mBand3, mChannelEQ.mBand4];
  const allParameters = bands.flatMap((_, bandIndex) => eqBandAssignments(hostAccess, bandIndex));
  const mode = resolveParameterSlots(options, EQ_PARAMETER_SLOTS);

  if (mode === "all") {
    return [
      {
        name: "Equalizer",
        assignments: buildTrackPageAssignments(
          { parameters: allParameters, extender: bands.map((band) => toggleEncoderAssignment(band.mOn)) },
          "all",
          options,
        ),
        areAssignmentsChannelRelated: false,
      },
    ];
  }

  const bandToggles = bands.map((band) => toggleEncoderAssignment(band.mOn));
  const chunks = chunkEncoders(allParameters, 8);
  return chunks.map((parameters, index) => {
    const extender = padExtender([...bandToggles, undefined, undefined, undefined, undefined]);
    return {
      name: chunks.length > 1 ? `Equalizer ${index + 1}` : "Equalizer",
      assignments: buildTrackPageAssignments({ parameters, extender }, "main", options),
      areAssignmentsChannelRelated: false,
    };
  });
};

// ---------------------------------------------------------------------------------------------
// Sends (Send group)
// ---------------------------------------------------------------------------------------------

/** Default layout of the Sends view (`"main"` = levels / pre-post on two pages; `"all"` = 16 slots). */
const SENDS_PARAMETER_SLOTS: ParameterSlotsLayout = "main";

export const sendsPages = (
  hostAccess: MR_HostAccess,
  options?: McuSurfaceOptions,
): EncoderPageConfig[] => {
  const mSends = hostAccess.mTrackSelection.mMixerChannel.mSends;
  const levelAssignments = createElements<EncoderAssignmentConfig>(sendSlotsCount, (slotIndex) => {
    const sendSlot = mSends.getByIndex(slotIndex);
    return {
      encoderParameter: sendSlot.mLevel,
      encoderParameterNameBuilder: (title1, title2) =>
        /^\d$/.test(title1) ? `Send ${title1}` : title1,
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameterDefault: 0.7890865802764893,
      pushToggleParameter: sendSlot.mOn,
    };
  });
  const prePostAssignments = createElements<EncoderAssignmentConfig>(
    sendSlotsCount,
    (slotIndex) => {
      const sendSlot = mSends.getByIndex(slotIndex);
      return {
        encoderParameter: sendSlot.mPrePost,
        encoderParameterNameBuilder: () => "PreFadr",
        displayMode: EncoderDisplayMode.Wrap,
        encoderParameterDefault: 0,
        pushToggleParameter: sendSlot.mPrePost,
      };
    },
  );
  const onToggles = createElements<EncoderAssignmentConfig>(sendSlotsCount, (slotIndex) =>
    toggleEncoderAssignment(mSends.getByIndex(slotIndex).mOn),
  );
  const mode = resolveParameterSlots(options, SENDS_PARAMETER_SLOTS);

  if (mode === "all") {
    return [
      {
        name: "Sends",
        assignments: buildTrackPageAssignments(
          { parameters: [...levelAssignments, ...prePostAssignments], extender: onToggles },
          "all",
          options,
        ),
        areAssignmentsChannelRelated: false,
      },
    ];
  }

  return [
    {
      name: "Sends 1",
      assignments: buildTrackPageAssignments(
        { parameters: levelAssignments, extender: onToggles },
        "main",
        options,
      ),
      areAssignmentsChannelRelated: false,
    },
    {
      name: "Sends 2",
      assignments: buildTrackPageAssignments(
        { parameters: prePostAssignments, extender: onToggles },
        "main",
        options,
      ),
      areAssignmentsChannelRelated: false,
    },
  ];
};

// ---------------------------------------------------------------------------------------------
// Cues (Send group) — all cue sends of the selected channel, Sends-style
// ---------------------------------------------------------------------------------------------

/** Default layout of the Cues view (`"main"` = cue send levels on X, On toggles on XS; `"all"` = 16 slots). */
const CUES_PARAMETER_SLOTS: ParameterSlotsLayout = "main";

export const cuesPages = (
  hostAccess: MR_HostAccess,
  options?: McuSurfaceOptions,
): EncoderPageConfig[] => {
  const mCueSends = hostAccess.mTrackSelection.mMixerChannel.mCueSends;
  const cueCount = Math.min(8, mDefaults.getMaxControlRoomCueChannels());
  const levelAssignments = createElements<EncoderAssignmentConfig>(cueCount, (slotIndex) => {
    const cueSlot = mCueSends.getByIndex(slotIndex);
    return {
      encoderParameter: cueSlot.mLevel,
      encoderParameterNameBuilder: (title1) => title1 || `Cue ${slotIndex + 1}`,
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameterDefault: 0.7890865802764893,
      pushToggleParameter: cueSlot.mOn,
    };
  });
  const onToggles = createElements<EncoderAssignmentConfig>(cueCount, (slotIndex) =>
    toggleEncoderAssignment(mCueSends.getByIndex(slotIndex).mOn),
  );
  const mode = resolveParameterSlots(options, CUES_PARAMETER_SLOTS);

  return [
    {
      name: "Cues",
      assignments: buildTrackPageAssignments(
        { parameters: levelAssignments, extender: onToggles },
        mode,
        options,
      ),
      areAssignmentsChannelRelated: false,
    },
  ];
};

// ---------------------------------------------------------------------------------------------
// VST Quick Controls (Instrument group) — instrument plugin parameter bank on X, plugin on/bypass/edit on XS
// ---------------------------------------------------------------------------------------------

/** Default layout of the VST Quick Controls view (`"main"` = plugin params on X; `"all"` = 16 slots). */
const VST_QUICK_CONTROLS_PARAMETER_SLOTS: ParameterSlotsLayout = "main";

export const vstQuickControlsPage = (
  hostAccess: MR_HostAccess,
  options?: McuSurfaceOptions,
): EncoderPageConfig => {
  const slot = hostAccess.mTrackSelection.mMixerChannel.mInstrumentPluginSlot;
  const bankZone = slot.mParameterBankZone;
  const mode = resolveParameterSlots(options, VST_QUICK_CONTROLS_PARAMETER_SLOTS);
  const extender =
    mode === "main"
      ? padExtender([
          toggleEncoderAssignment(slot.mOn),
          toggleEncoderAssignment(slot.mBypass),
          toggleEncoderAssignment(slot.mEdit),
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
        ])
      : undefined;
  return {
    name: "VST Quick Controls",
    useDynamicPageName: true,
    dynamicPageNameSourceIndex: mode === "main" ? mainDeviceFirstEncoderIndex(options) : 0,
    assignments: buildTrackPageAssignments(
      {
        parameters: () => ({
          encoderParameter: bankZone.makeParameterValue(),
          displayMode: EncoderDisplayMode.SingleDot,
          onPush: invertEncoderValueIfOneOrZero,
        }),
        extender,
      },
      mode,
      options,
    ),
    areAssignmentsChannelRelated: false,
    enhanceMapping(encoderPage, _pageGroup, mappingDependencies) {
      if (mode !== "main") {
        return;
      }
      bindParameterBankPaging(encoderPage, bankZone, mappingDependencies);
    },
  };
};

// ---------------------------------------------------------------------------------------------
// Channel Strip effect views (Instrument group: Gate / Compressor / Tools / Saturator / Limiter)
// ---------------------------------------------------------------------------------------------

const enum StripEffectType {
  Gate = "mGate",
  Compressor = "mCompressor",
  Tools = "mTools",
  Saturator = "mSaturator",
  Limiter = "mLimiter",
}

/** Default layout of the strip-effect views (`"main"` = params on X, bypass on XS; `"all"` = 8 old slots). */
const STRIP_EFFECT_PARAMETER_SLOTS: ParameterSlotsLayout = "main";

const stripEffectViews: Array<{ name: string; type: StripEffectType }> = [
  { name: "Gate", type: StripEffectType.Gate },
  { name: "Compressor", type: StripEffectType.Compressor },
  { name: "Tools", type: StripEffectType.Tools },
  { name: "Saturator", type: StripEffectType.Saturator },
  { name: "Limiter", type: StripEffectType.Limiter },
];

let stripBankVariableCounter = 0;

export const stripEffectPages = (
  hostAccess: MR_HostAccess,
  options?: McuSurfaceOptions,
): EncoderPageConfig[] => {
  const stripEffects =
    hostAccess.mTrackSelection.mMixerChannel.mInsertAndStripEffects.mStripEffects;
  const mode = resolveParameterSlots(options, STRIP_EFFECT_PARAMETER_SLOTS);

  return stripEffectViews.map(({ name, type }) => {
    const stripEffect = stripEffects[type];
    const bankZone = stripEffect.mParameterBankZone;
    const parameters = createElements<EncoderAssignmentConfig>(8, () => ({
      encoderParameter: bankZone.makeParameterValue(),
      displayMode: EncoderDisplayMode.SingleDot,
      onPush: invertEncoderValueIfOneOrZero,
    }));
    const extender =
      mode === "main"
        ? padExtender([
            toggleEncoderAssignment(stripEffect.mBypass),
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
          ])
        : undefined;

    // Parameter-bank paging state of this strip effect: a strip effect can have several 8-parameter
    // bank pages (Gate has 2). The jog wheel includes these pages in its scrolling before moving to
    // the next encoder page; Channel ◀ ▶ keep paging the banks directly.
    let bankPageIndex = 0;
    let bankPageCount = 1;
    let bankPageCountKnown = false;
    let scanCounter = 0;
    let bankStepCounter = 0;
    let wheelScrollImpl: ((context: MR_ActiveDevice, direction: 1 | -1) => boolean) | undefined;
    const bankVariableId = ++stripBankVariableCounter;

    return {
      name,
      assignments: buildTrackPageAssignments({ parameters, extender }, mode, options),
      areAssignmentsChannelRelated: false,
      wheelScroll: (context, direction) =>
        wheelScrollImpl ? wheelScrollImpl(context, direction) : false,
      enhanceMapping(encoderPage, _pageGroup, mappingDependencies) {
        if (mode !== "main") {
          return;
        }
        try {
          const { page, globalState, timerUtils, devices } = mappingDependencies;

          // Bank stepping goes through action bindings on custom value variables (the same proven
          // mechanism the Channel ◀ ▶ buttons and the Plug-In page's wheel paging use), not through
          // a direct host action trigger.
          let surface = mappingDependencies.mainDevices[0]?.surface;
          for (const device of devices) {
            if (device.surface) {
              surface = device.surface;
              break;
            }
          }
          let bankNextVariable: MR_SurfaceCustomValueVariable | undefined;
          let bankPrevVariable: MR_SurfaceCustomValueVariable | undefined;
          if (surface) {
            bankNextVariable = surface.makeCustomValueVariable(
              "stripBankNext_" + name + "_" + bankVariableId,
            );
            bankPrevVariable = surface.makeCustomValueVariable(
              "stripBankPrev_" + name + "_" + bankVariableId,
            );
            page.makeActionBinding(bankNextVariable, bankZone.mAction.mNextBank);
            page.makeActionBinding(bankPrevVariable, bankZone.mAction.mPrevBank);
          }

          const scanParamCount = (mapping: MR_ActiveMapping) => {
            try {
              const da = page.mHostAccess.makeDirectAccess(
                stripEffect as unknown as MR_HostObject,
              );
              da.activate(mapping);
              const baseId = da.getBaseObjectID(mapping);
              const paramCount = da.getNumberOfParameters(mapping, baseId);
              const childCount = da.getNumberOfChildObjects(mapping, baseId);
              if (paramCount > 0) {
                bankPageCount = Math.max(1, Math.ceil(paramCount / 8));
                bankPageCountKnown = true;
                if (bankPageIndex > bankPageCount - 1) {
                  bankPageIndex = bankPageCount - 1;
                }
              }
              console.log(
                "[strip-bank] " +
                  name +
                  ": params=" +
                  paramCount +
                  " bankPages=" +
                  bankPageCount +
                  " children=" +
                  childCount +
                  (bankPageCountKnown ? "" : " (unknown)"),
              );
            } catch (error) {
              console.log("[strip-bank] " + name + " scan failed: " + error);
            }
          };

          const scheduleScan = (context: MR_ActiveDevice) => {
            const scanId = ++scanCounter;
            timerUtils.setTimeout(
              context,
              "stripBankScan_" + name + "_" + scanId,
              (timeoutContext) => {
                const mapping = globalState.getActiveMapping(timeoutContext);
                if (mapping) {
                  scanParamCount(mapping);
                }
              },
              0.15,
            );
          };

          const triggerBankStep = (context: MR_ActiveDevice, direction: 1 | -1) => {
            const variable = direction > 0 ? bankNextVariable : bankPrevVariable;
            if (!variable) {
              console.log("[strip-bank] " + name + " bank step skipped: no surface variable");
              return;
            }
            const stepId = ++bankStepCounter;
            timerUtils.setTimeout(
              context,
              "stripBankStep_" + name + "_" + stepId,
              (timeoutContext) => {
                console.log(
                  "[strip-bank] " +
                    name +
                    " pulse " +
                    (direction > 0 ? "nextBank" : "prevBank") +
                    " #" +
                    stepId,
                );
                variable.setProcessValue(timeoutContext, 1);
                timerUtils.setTimeout(
                  timeoutContext,
                  "stripBankStepReset_" + name + "_" + stepId,
                  (resetContext) => {
                    variable.setProcessValue(resetContext, 0);
                  },
                  0.075,
                );
              },
              0.02,
            );
          };
          wheelScrollImpl = (context, direction) => {
            if (!bankPageCountKnown) {
              scheduleScan(context);
              return false;
            }
            if (direction > 0) {
              if (bankPageIndex >= bankPageCount - 1) {
                return false;
              }
              bankPageIndex++;
              triggerBankStep(context, 1);
              console.log(
                "[strip-bank] " +
                  name +
                  " -> bank page " +
                  (bankPageIndex + 1) +
                  "/" +
                  bankPageCount,
              );
              return true;
            }
            if (bankPageIndex <= 0) {
              return false;
            }
            bankPageIndex--;
            triggerBankStep(context, -1);
            console.log(
              "[strip-bank] " +
                name +
                " -> bank page " +
                (bankPageIndex + 1) +
                "/" +
                bankPageCount,
            );
            return true;
          };

          bindParameterBankPaging(encoderPage, bankZone, mappingDependencies, {
            onPrev: () => {
              bankPageIndex = bankPageCountKnown
                ? (bankPageIndex - 1 + bankPageCount) % bankPageCount
                : Math.max(0, bankPageIndex - 1);
            },
            onNext: () => {
              bankPageIndex = bankPageCountKnown
                ? (bankPageIndex + 1) % bankPageCount
                : bankPageIndex + 1;
            },
          });

          const originalOnActivated = encoderPage.onActivated.bind(encoderPage);
          encoderPage.onActivated = (context: MR_ActiveDevice) => {
            originalOnActivated(context);
            scheduleScan(context);
          };

          globalState.selectedTrackName.addOnChangeCallback((context) => {
            if (encoderPage.isActive.get(context)) {
              scheduleScan(context);
            }
          });
        } catch (error) {
          console.log("[strip-bank] " + name + " setup failed: " + error);
        }
      },
    };
  });
};

// ---------------------------------------------------------------------------------------------
// Quick Controls (Track group, first page) — DirectAccess-filtered, 8 QCs per page on X
// ---------------------------------------------------------------------------------------------

interface QuickControlSlotInfo {
  title: string;
  discrete: boolean;
  automatable: boolean;
}

/** Default layout of the Quick Controls view (`"main"` = two pages of 8 QCs on X; `"all"` = 16 slots). */
const QUICK_CONTROLS_PARAMETER_SLOTS: ParameterSlotsLayout = "main";

const makeQuickControlsPage = (
  hostAccess: MR_HostAccess,
  options: McuSurfaceOptions | undefined,
  mode: ParameterSlotsLayout,
  pageName: string,
  qcOffset: number,
): EncoderPageConfig => {
  const quickControls = hostAccess.mTrackSelection.mMixerChannel.mQuickControls;
  const slotInfos: Array<QuickControlSlotInfo | undefined> = [];
  const tabSwitch = createTabSwitch();
  const parameterSlots = createElements<EncoderAssignmentConfig>(
    mode === "all" ? 16 : 8,
    (slotIndex) => {
      const qcIndex = mode === "all" ? slotIndex : qcOffset + slotIndex;
      return {
        encoderParameter: quickControls.getByIndex(qcIndex),
        displayMode: EncoderDisplayMode.SingleDot,
        onPush: (context, encoder) => {
          const info = slotInfos[qcIndex];
          if (!info || info.discrete) {
            invertEncoderValueIfOneOrZero(context, encoder);
          }
        },
      };
    },
  );
  const extender =
    mode === "main"
      ? padExtender([
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          tabSwitch.assignment,
        ])
      : undefined;

  return {
    name: pageName,
    assignments: buildTrackPageAssignments(
      { parameters: parameterSlots, extender },
      mode,
      options,
    ),
    areAssignmentsChannelRelated: false,

    enhanceMapping(encoderPage, _pageGroup, mappingDependencies) {
      if (mode === "main") {
        tabSwitch.enhance(encoderPage, mappingDependencies);
      }
      const { page, globalState, timerUtils, channelElements, channelTextManagers } =
        mappingDependencies;
      const channelCount = channelElements.length;
      const deviceKinds = mappingDependencies.options.devices ?? ["extender", "main"];
      const isExtenderEncoder = (channelIndex: number) =>
        deviceKinds[Math.floor(channelIndex / 8)] === "extender";
      let scanCounter = 0;

      // Enumerates the selected track's Quick Controls via DirectAccess (timer callbacks only).
      const scanQuickControls = (mapping: MR_ActiveMapping): boolean => {
        try {
          const da = page.mHostAccess.makeDirectAccess(
            page.mHostAccess.mTrackSelection.mMixerChannel,
          );
          da.activate(mapping);
          const baseId = da.getBaseObjectID(mapping);
          const childCount = da.getNumberOfChildObjects(mapping, baseId);
          let qcId: number | undefined;
          for (let i = 0; i < childCount; i++) {
            const childId = da.getChildObjectID(mapping, baseId, i);
            const title = String(da.getObjectTitle(mapping, childId) || "");
            const typeName = String(da.getObjectTypeName(mapping, childId) || "");
            if (/quick\s*control/i.test(title) || /quickcontrol/i.test(typeName)) {
              qcId = childId;
              break;
            }
          }
          if (qcId === undefined) {
            console.log("[quick-controls] DA: no Quick Controls child object found");
            return false;
          }
          const paramCount = da.getNumberOfParameters(mapping, qcId);
          console.log(
            "[quick-controls] DA: quick controls object has " + paramCount + " parameter(s)",
          );
          if (paramCount <= 0) {
            return false;
          }
          for (let i = 0; i < 16; i++) {
            if (i >= paramCount) {
              slotInfos[i] = undefined;
              continue;
            }
            try {
              const tag = da.getParameterTagByIndex(mapping, qcId, i);
              const title = String(da.getParameterTitle(mapping, qcId, tag, 64) || "").trim();
              const typeName = String(da.getParameterProcessValueType(mapping, qcId, tag) || "");
              const automatable = Boolean(da.isParameterAutomatable(mapping, qcId, tag));
              slotInfos[i] = { title, discrete: /discrete/i.test(typeName), automatable };
              console.log(
                "[quick-controls] slot " +
                  (i + 1) +
                  ": " +
                  JSON.stringify(title) +
                  " type=" +
                  typeName +
                  " automatable=" +
                  automatable,
              );
            } catch (error) {
              slotInfos[i] = undefined;
            }
          }
          return true;
        } catch (error) {
          console.log("[quick-controls] DA scan failed: " + error);
          return false;
        }
      };

      const applySlotInfos = (context: MR_ActiveDevice, hasInfo: boolean) => {
        for (let i = 0; i < channelCount; i++) {
          const encoder = channelElements[i]?.encoder;
          const textManager = channelTextManagers[i];
          if (!encoder || !textManager) {
            continue;
          }
          const extender = isExtenderEncoder(i);
          // Which logical quick-control slot this physical encoder represents.
          const qcIndex = mode === "all" ? i : extender ? -1 : qcOffset + (i % 8);
          if (qcIndex < 0) {
            // "main" layout: the extender top screen stays empty for the Quick Controls view.
            textManager.setDisplayHidden(context, true);
            encoder.displayMode.set(context, EncoderDisplayMode.SingleDot);
            continue;
          }
          if (!hasInfo) {
            textManager.setDisplayHidden(context, false);
            encoder.displayMode.set(context, EncoderDisplayMode.SingleDot);
            continue;
          }
          const info = slotInfos[qcIndex];
          const hidden = !info || info.title === "" || !info.automatable;
          textManager.setDisplayHidden(context, hidden);
          if (!hidden && info) {
            encoder.displayMode.set(
              context,
              info.discrete ? EncoderDisplayMode.Wrap : EncoderDisplayMode.SingleDot,
            );
            textManager.onParameterTitleChange(context, "", info.title);
          }
        }
      };

      const scheduleScan = (context: MR_ActiveDevice) => {
        const scanId = ++scanCounter;
        timerUtils.setTimeout(
          context,
          "quickControlsScan_" + pageName.replace(/\s+/g, "") + "_" + scanId,
          (timeoutContext) => {
            const mapping = globalState.activeMapping.get(timeoutContext);
            if (!mapping) {
              console.log("[quick-controls] no active mapping for DA scan");
              return;
            }
            const hasInfo = scanQuickControls(mapping);
            applySlotInfos(timeoutContext, hasInfo);
          },
          0.1,
        );
      };

      const originalOnActivated = encoderPage.onActivated.bind(encoderPage);
      encoderPage.onActivated = (context: MR_ActiveDevice) => {
        originalOnActivated(context);
        scheduleScan(context);
      };

      const originalOnDeactivated = encoderPage.onDeactivated.bind(encoderPage);
      encoderPage.onDeactivated = (context: MR_ActiveDevice) => {
        originalOnDeactivated(context);
        for (let i = 0; i < channelCount; i++) {
          channelTextManagers[i]?.setDisplayHidden(context, false);
        }
      };

      globalState.selectedTrackName.addOnChangeCallback((context) => {
        if (encoderPage.isActive.get(context)) {
          scheduleScan(context);
        }
      });
    },
  };
};

export const quickControlsPages = (
  hostAccess: MR_HostAccess,
  options?: McuSurfaceOptions,
): EncoderPageConfig[] => {
  const mode = resolveParameterSlots(options, QUICK_CONTROLS_PARAMETER_SLOTS);
  // A track has only 8 Quick Controls, so there is a single Quick Controls page in both layouts.
  return [makeQuickControlsPage(hostAccess, options, mode, "Quick Controls", 0)];
};

// ---------------------------------------------------------------------------------------------
// Track Channel page (Track group, second page) — selected-track input controls
// ---------------------------------------------------------------------------------------------

/** Default layout of the Channel page (`"main"` = 5 controls on X; `"all"` = 16 slots). */
const TRACK_CHANNEL_PARAMETER_SLOTS: ParameterSlotsLayout = "main";

export const trackChannelPage = (
  hostAccess: MR_HostAccess,
  options?: McuSurfaceOptions,
): EncoderPageConfig => {
  const channel = hostAccess.mTrackSelection.mMixerChannel;
  const tabSwitch = createTabSwitch();
  const parameters: EncoderAssignmentConfig[] = [
    {
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameter: channel.mValue.mMonitorEnable,
      encoderParameterDefault: 0,
      pushToggleParameter: channel.mValue.mMonitorEnable,
    },
    {
      displayMode: EncoderDisplayMode.BoostOrCut,
      encoderParameter: channel.mPreFilter.mGain,
      encoderParameterDefault: 0.5,
    },
    {
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameter: channel.mPreFilter.mPhaseSwitch,
      encoderParameterDefault: 0,
      pushToggleParameter: channel.mPreFilter.mPhaseSwitch,
    },
    {
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameter: channel.mPreFilter.mLowCutFreq,
      encoderParameterDefault: 0,
      pushToggleParameter: channel.mPreFilter.mLowCutOn,
      pushToggleParameterPrefix: "LC ",
    },
    {
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameter: channel.mPreFilter.mHighCutFreq,
      encoderParameterDefault: 1,
      pushToggleParameter: channel.mPreFilter.mHighCutOn,
      pushToggleParameterPrefix: "HC ",
    },
  ];
  const mode = resolveParameterSlots(options, TRACK_CHANNEL_PARAMETER_SLOTS);
  const extender =
    mode === "main"
      ? padExtender([
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          tabSwitch.assignment,
        ])
      : undefined;

  return {
    name: "Channel",
    assignments: buildTrackPageAssignments({ parameters, extender }, mode, options),
    areAssignmentsChannelRelated: false,
    enhanceMapping(encoderPage, _pageGroup, mappingDependencies) {
      if (mode === "main") {
        tabSwitch.enhance(encoderPage, mappingDependencies);
      }
    },
  };
};

// ---------------------------------------------------------------------------------------------
// Track page (Track group, single page) — Quick Controls on XS + Channel controls on X
// ---------------------------------------------------------------------------------------------

/** Default layout of the combined Track page (`"main"` = QCs on XS, Channel controls on X). */
const TRACK_PAGE_PARAMETER_SLOTS: ParameterSlotsLayout = "main";

/**
 * Combined TRACK view: everything about the selected track at once — Quick Controls 1–8 on the
 * main (X) encoders and the selected-track input controls (Monitor, Input Gain, Input Phase, Low
 * Cut Freq, Low Cut Slope, High Cut Freq, High Cut Slope) on the extender (XS) encoders 1–7
 * (8 empty). Top screen banner right labels differ per unit (XS "Channel", X "Quick Controls").
 */
export const trackPage = (
  hostAccess: MR_HostAccess,
  options?: McuSurfaceOptions,
): EncoderPageConfig => {
  const channel = hostAccess.mTrackSelection.mMixerChannel;
  const quickControls = channel.mQuickControls;
  const mode = resolveParameterSlots(options, TRACK_PAGE_PARAMETER_SLOTS);
  const slotInfos: Array<QuickControlSlotInfo | undefined> = [];

  // Main (X) encoders 1–8: Quick Controls 1–8 (DirectAccess filter/type applied in enhanceMapping).
  const quickControlParameters = (slotIndex: number): EncoderAssignmentConfig => {
    const qcIndex = slotIndex % 8;
    return {
      encoderParameter: quickControls.getByIndex(qcIndex),
      displayMode: EncoderDisplayMode.SingleDot,
      onPush: (context, encoder) => {
        const info = slotInfos[qcIndex];
        if (!info || info.discrete) {
          invertEncoderValueIfOneOrZero(context, encoder);
        }
      },
    };
  };

  // Extender (XS) encoders 1–7: channel input controls (Monitor, Input Gain, Phase, Low Cut Freq,
  // Low Cut Slope, High Cut Freq, High Cut Slope); 8 empty.
  const extender: EncoderAssignmentConfig[] = [
    {
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameter: channel.mValue.mMonitorEnable,
      encoderParameterDefault: 0,
      pushToggleParameter: channel.mValue.mMonitorEnable,
    },
    {
      displayMode: EncoderDisplayMode.BoostOrCut,
      encoderParameter: channel.mPreFilter.mGain,
      encoderParameterDefault: 0.5,
    },
    {
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameter: channel.mPreFilter.mPhaseSwitch,
      encoderParameterDefault: 0,
      pushToggleParameter: channel.mPreFilter.mPhaseSwitch,
    },
    {
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameter: channel.mPreFilter.mLowCutFreq,
      encoderParameterDefault: 0,
      pushToggleParameter: channel.mPreFilter.mLowCutOn,
      pushToggleParameterPrefix: "LC ",
    },
    {
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameter: channel.mPreFilter.mLowCutSlope,
    },
    {
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameter: channel.mPreFilter.mHighCutFreq,
      encoderParameterDefault: 1,
      pushToggleParameter: channel.mPreFilter.mHighCutOn,
      pushToggleParameterPrefix: "HC ",
    },
    {
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameter: channel.mPreFilter.mHighCutSlope,
    },
    emptyEncoderAssignment(),
  ];

  return {
    name: "Track",
    topRowRightText: { main: "Quick Controls", extender: "Channel" },
    assignments: buildTrackPageAssignments(
      { parameters: quickControlParameters, extender },
      mode,
      options,
    ),
    areAssignmentsChannelRelated: false,
    enhanceMapping(encoderPage, _pageGroup, mappingDependencies) {
      if (mode !== "main") {
        return;
      }
      try {
        const { page, globalState, timerUtils, channelElements, channelTextManagers } =
          mappingDependencies;
        const deviceKinds = mappingDependencies.options.devices ?? ["extender", "main"];
        const mainDeviceIndex = Math.max(deviceKinds.indexOf("main"), 0);
        let scanCounter = 0;
        const scanQuickControls = (mapping: MR_ActiveMapping): boolean => {
          try {
            const da = page.mHostAccess.makeDirectAccess(
              page.mHostAccess.mTrackSelection.mMixerChannel,
            );
            da.activate(mapping);
            const baseId = da.getBaseObjectID(mapping);
            const childCount = da.getNumberOfChildObjects(mapping, baseId);
            let qcId: number | undefined;
            for (let i = 0; i < childCount; i++) {
              const childId = da.getChildObjectID(mapping, baseId, i);
              const title = String(da.getObjectTitle(mapping, childId) || "");
              const typeName = String(da.getObjectTypeName(mapping, childId) || "");
              if (/quick\s*control/i.test(title) || /quickcontrol/i.test(typeName)) {
                qcId = childId;
                break;
              }
            }
            if (qcId === undefined) {
              console.log("[track-page] DA: no Quick Controls child object found");
              return false;
            }
            const paramCount = da.getNumberOfParameters(mapping, qcId);
            console.log(
              "[track-page] DA: quick controls object has " + paramCount + " parameter(s)",
            );
            if (paramCount <= 0) {
              return false;
            }
            for (let i = 0; i < 8; i++) {
              if (i >= paramCount) {
                slotInfos[i] = undefined;
                continue;
              }
              try {
                const tag = da.getParameterTagByIndex(mapping, qcId, i);
                const title = String(da.getParameterTitle(mapping, qcId, tag, 64) || "").trim();
                const typeName = String(da.getParameterProcessValueType(mapping, qcId, tag) || "");
                const automatable = Boolean(da.isParameterAutomatable(mapping, qcId, tag));
                slotInfos[i] = { title, discrete: /discrete/i.test(typeName), automatable };
              } catch (error) {
                slotInfos[i] = undefined;
              }
            }
            return true;
          } catch (error) {
            console.log("[track-page] DA scan failed: " + error);
            return false;
          }
        };
        const applySlotInfos = (context: MR_ActiveDevice, hasInfo: boolean) => {
          for (let slot = 0; slot < 8; slot++) {
            const channelIndex = mainDeviceIndex * 8 + slot;
            const encoder = channelElements[channelIndex]?.encoder;
            const textManager = channelTextManagers[channelIndex];
            if (!encoder || !textManager) {
              continue;
            }
            if (!hasInfo) {
              textManager.setDisplayHidden(context, false);
              encoder.displayMode.set(context, EncoderDisplayMode.SingleDot);
              continue;
            }
            const info = slotInfos[slot];
            const hidden = !info || info.title === "" || !info.automatable;
            textManager.setDisplayHidden(context, hidden);
            if (!hidden && info) {
              encoder.displayMode.set(
                context,
                info.discrete ? EncoderDisplayMode.Wrap : EncoderDisplayMode.SingleDot,
              );
              textManager.onParameterTitleChange(context, "", info.title);
            }
          }
        };

        const scheduleScan = (context: MR_ActiveDevice) => {
          const scanId = ++scanCounter;
          timerUtils.setTimeout(
            context,
            "trackPageScan_" + scanId,
            (timeoutContext) => {
              const mapping = globalState.getActiveMapping(timeoutContext);
              if (!mapping) {
                return;
              }
              const hasInfo = scanQuickControls(mapping);
              applySlotInfos(timeoutContext, hasInfo);
            },
            0.1,
          );
        };

        const originalOnActivated = encoderPage.onActivated.bind(encoderPage);
        encoderPage.onActivated = (context: MR_ActiveDevice) => {
          originalOnActivated(context);
          scheduleScan(context);
        };

        const originalOnDeactivated = encoderPage.onDeactivated.bind(encoderPage);
        encoderPage.onDeactivated = (context: MR_ActiveDevice) => {
          originalOnDeactivated(context);
          for (let slot = 0; slot < 8; slot++) {
            const channelIndex = mainDeviceIndex * 8 + slot;
            channelTextManagers[channelIndex]?.setDisplayHidden(context, false);
          }
        };

        globalState.selectedTrackName.addOnChangeCallback((context) => {
          if (encoderPage.isActive.get(context)) {
            scheduleScan(context);
          }
        });
      } catch (error) {
        console.log("[track-page] DA setup failed: " + error);
      }
    },
  };
};

// ---------------------------------------------------------------------------------------------
// Instrument group wiring — skip VST Quick Controls on non-instrument tracks (lands on Gate)
// ---------------------------------------------------------------------------------------------

/**
 * Builds the Instrument encoder pages (VST Quick Controls + strip effects) and wires the
 * instrument-presence skip: the instrument plugin slot is probed via DirectAccess from timer
 * callbacks and cached; when the selected track has no instrument plugin the VST Quick Controls
 * page hands over to the Gate page — synchronously on activation when the cache is warm (no visible
 * flash) and after a probe when the selected track changes while VST Quick Controls is active.
 */
export const instrumentPages = (
  hostAccess: MR_HostAccess,
  options?: McuSurfaceOptions,
): EncoderPageConfig[] => {
  const stripPages = stripEffectPages(hostAccess, options);
  const vstPage = vstQuickControlsPage(hostAccess, options);
  const mode = resolveParameterSlots(options, VST_QUICK_CONTROLS_PARAMETER_SLOTS);
  if (mode !== "main" || stripPages.length === 0) {
    return [vstPage, ...stripPages];
  }

  let hasInstrument: boolean | undefined;
  // Synchronous skip predicate for page navigation (activator button / jog wheel): on tracks
  // without an instrument plugin, navigation bypasses VST Quick Controls in the direction of
  // travel (forward lands on Gate, backward wraps to Limiter).
  vstPage.skipWhen = () => hasInstrument === false;

  // Gate is the first strip-effects page (Gate, Compressor, Tools, Saturator, Limiter).
  const gatePage = stripPages[0];
  let gateActivator: ((context: MR_ActiveDevice) => void) | undefined;
  const originalGateEnhance = gatePage.enhanceMapping;
  gatePage.enhanceMapping = (encoderPage, pageGroup, mappingDependencies) => {
    if (originalGateEnhance) {
      originalGateEnhance(encoderPage, pageGroup, mappingDependencies);
    }
    const { globalState } = mappingDependencies;
    gateActivator = (context: MR_ActiveDevice) => {
      const mapping = globalState.getActiveMapping(context);
      if (mapping) {
        encoderPage.subPages.default.mAction.mActivate.trigger(mapping);
      }
    };
  };
  const originalVstEnhance = vstPage.enhanceMapping;
  vstPage.enhanceMapping = (encoderPage, pageGroup, mappingDependencies) => {
    if (originalVstEnhance) {
      originalVstEnhance(encoderPage, pageGroup, mappingDependencies);
    }
    try {
      const { page, globalState, timerUtils } = mappingDependencies;
      let probeCounter = 0;

      const goToGate = (context: MR_ActiveDevice, reason: string): boolean => {
        if (!gateActivator) {
          return false;
        }
        console.log("[instrument-view] non-instrument track -> Gate (" + reason + ")");
        gateActivator(context);
        return true;
      };

      const scheduleProbe = (context: MR_ActiveDevice) => {
        const probeId = ++probeCounter;
        timerUtils.setTimeout(
          context,
          "instrumentProbe_" + probeId,
          (timeoutContext) => {
            const mapping = globalState.getActiveMapping(timeoutContext);
            if (!mapping) {
              return;
            }
            const result = detectInstrumentPlugin(page, mapping);
            if (result !== undefined) {
              hasInstrument = result;
            }
            if (result === false && encoderPage.isActive.get(timeoutContext)) {
              goToGate(timeoutContext, "probe");
            }
          },
          0.05,
        );
      };

      const originalOnActivated = encoderPage.onActivated.bind(encoderPage);
      encoderPage.onActivated = (context: MR_ActiveDevice) => {
        if (hasInstrument === false) {
          // Cache says this track has no instrument plugin: hand over to Gate immediately, before
          // activating this page (avoids flashing the "VST Quick Controls" page name/bindings).
          goToGate(context, "activation");
          return;
        }
        originalOnActivated(context);
        scheduleProbe(context);
      };

      globalState.selectedTrackName.addOnChangeCallback((context) => {
        hasInstrument = undefined;
        scheduleProbe(context);
      });
    } catch (error) {
      console.log("[instrument-view] skip setup failed: " + error);
    }
  };
  return [vstPage, ...stripPages];
};
