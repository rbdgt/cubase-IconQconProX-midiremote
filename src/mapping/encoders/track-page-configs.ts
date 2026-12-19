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
import { buildTrackPageAssignments, chunkEncoders, resolveParameterSlots } from "./assignments";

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

/** Creates an XS encoder assignment that pulses a command binding (push = next, Shift+push = prev). */
let tabSwitchVariableCounter = 0;
const createTabSwitch = () => {
  let next: ((context: MR_ActiveDevice) => void) | undefined;
  let previous: ((context: MR_ActiveDevice) => void) | undefined;
  const assignment: EncoderAssignmentConfig = {
    displayMode: EncoderDisplayMode.SingleDot,
    onPush: (context) => {
      if (next) next(context);
    },
    onShiftPush: (context) => {
      if (previous) previous(context);
    },
  };
  const enhance = (encoderPage: EncoderPage, dependencies: EncoderMappingDependencies) => {
    try {
      const surface =
        dependencies.devices.find((device) => device.surface)?.surface ??
        dependencies.mainDevices[0]?.surface;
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
      next = (context) => pulse(nextVariable, context, "Show Next Tab");
      previous = (context) => pulse(previousVariable, context, "Show Previous Tab");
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
    const tabSwitch = createTabSwitch();
    const extender = padExtender([...bandToggles, undefined, undefined, undefined, tabSwitch.assignment]);
    return {
      name: chunks.length > 1 ? `Equalizer ${index + 1}` : "Equalizer",
      assignments: buildTrackPageAssignments({ parameters, extender }, "main", options),
      areAssignmentsChannelRelated: false,
      enhanceMapping(encoderPage, _pageGroup, mappingDependencies) {
        tabSwitch.enhance(encoderPage, mappingDependencies);
      },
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
  const tabSwitch = createTabSwitch();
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
          tabSwitch.assignment,
        ])
      : undefined;
  let trackPage: MR_FactoryMappingPage | undefined;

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
    // On non-instrument tracks the instrument plugin slot is empty: skip this page (lands on Gate).
    skipWhen: (_context, mapping) => {
      if (mode !== "main" || !trackPage) {
        return false;
      }
      return detectInstrumentPlugin(trackPage, mapping) === false;
    },
    enhanceMapping(encoderPage, _pageGroup, mappingDependencies) {
      const { page, globalState, timerUtils } = mappingDependencies;
      trackPage = page;
      if (mode !== "main") {
        return;
      }
      tabSwitch.enhance(encoderPage, mappingDependencies);

      // Banner suffix reflects the parameter-bank page: first page = VST QC, following = VST
      // parameters. No bank-index API exists, so the index is tracked from our own Channel ◀ ▶
      // bindings after resetting the bank on entering the view.
      let bankPageIndex = 0;
      const updateSuffix = (context: MR_ActiveDevice) => {
        globalState.activeEncoderPageBannerSuffix.set(
          context,
          bankPageIndex === 0 ? " - VST QC" : " - VST parameters",
        );
      };
      bindParameterBankPaging(encoderPage, bankZone, mappingDependencies, {
        onPrev: (context) => {
          bankPageIndex--;
          updateSuffix(context);
        },
        onNext: (context) => {
          bankPageIndex++;
          updateSuffix(context);
        },
      });
      try {
        bankZone.mOnTitleChange = (_context, _mapping, title) => {
          console.log("[instrument-view] bank title=" + JSON.stringify(title));
        };
      } catch (error) {
        console.log("[instrument-view] cannot listen to bank titles: " + error);
      }

      let activationCounter = 0;
      const originalOnActivated = encoderPage.onActivated.bind(encoderPage);
      encoderPage.onActivated = (context: MR_ActiveDevice) => {
        originalOnActivated(context);
        const activationId = ++activationCounter;
        timerUtils.setTimeout(
          context,
          "vstQcEnter_" + activationId,
          (timeoutContext) => {
            const mapping = globalState.activeMapping.get(timeoutContext);
            if (!mapping) {
              return;
            }
            const hasInstrument = detectInstrumentPlugin(page, mapping);
            if (hasInstrument === false) {
              // Non-instrument track: the page-skip logic redirects to Gate.
              return;
            }
            bankPageIndex = 0;
            bankZone.mAction.mResetBank.trigger(mapping);
            updateSuffix(timeoutContext);
          },
          0.15,
        );
      };
      const originalOnDeactivated = encoderPage.onDeactivated.bind(encoderPage);
      encoderPage.onDeactivated = (context: MR_ActiveDevice) => {
        originalOnDeactivated(context);
        globalState.activeEncoderPageBannerSuffix.set(context, "");
      };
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
    const tabSwitch = createTabSwitch();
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
            tabSwitch.assignment,
          ])
        : undefined;

    return {
      name,
      assignments: buildTrackPageAssignments({ parameters, extender }, mode, options),
      areAssignmentsChannelRelated: false,
      enhanceMapping(encoderPage, _pageGroup, mappingDependencies) {
        if (mode === "main") {
          tabSwitch.enhance(encoderPage, mappingDependencies);
          bindParameterBankPaging(encoderPage, bankZone, mappingDependencies);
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
