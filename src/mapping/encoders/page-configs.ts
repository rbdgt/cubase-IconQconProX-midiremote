import { mDefaults } from "midiremote_api_v1";
import {
  EncoderAssignmentConfig,
  EncoderMappingDependencies,
  EncoderPage,
  EncoderPageConfig,
} from "./EncoderPage";
import { EncoderDisplayMode, LedPushEncoder } from "/decorators/surface-elements/LedPushEncoder";
import { Device, MainDevice } from "/devices";
import type { McuSurfaceOptions, ParameterSlotsLayout } from "/engine/mcu/options";
import { createElements } from "/util";
import { jogWheelState } from "../control";
import {
  buildTrackPageAssignments,
  chunkEncoders,
  emptyEncoderAssignment,
  resolveParameterSlots,
} from "./assignments";

const sendSlotsCount = mDefaults.getNumberOfSendSlots();

const invertEncoderValueIfOneOrZero = (context: MR_ActiveDevice, encoder: LedPushEncoder) => {
  const encoderValue = encoder.mEncoderValue.getProcessValue(context);
  if (encoderValue === 0 || encoderValue === 1) {
    encoder.mEncoderValue.setProcessValue(context, 1 - encoderValue);
  }
};

/**
 * Binds the main devices' Channel ◀ ▶ buttons to a plugin parameter bank zone (prev/next bank) on
 * a track-focused page in the `"main"` layout — the same paging the Plug-In page uses, without the
 * jog-wheel override. Subpage placement matches `mapChannelButtonsToParameterPageNavigation`.
 */
const bindParameterBankPaging = (
  encoderPage: EncoderPage,
  bankZone: MR_HostPluginParameterBankZone,
  mappingDependencies: EncoderMappingDependencies,
) => {
  const { page, mainDevices, options } = mappingDependencies;
  const actions = bankZone.mAction;
  const subPages = encoderPage.subPages;
  for (const device of mainDevices) {
    const channelButtons = device.controlSectionElements.buttons.navigation.channel;
    for (const subPage of options.mapChannelButtonsToParameterPageNavigation
      ? [subPages.default, subPages.flip]
      : [subPages.defaultShift, subPages.flipShift]) {
      page
        .makeActionBinding(channelButtons.left.mSurfaceValue, actions.mPrevBank)
        .setSubPage(subPage);
      page
        .makeActionBinding(channelButtons.right.mSurfaceValue, actions.mNextBank)
        .setSubPage(subPage);
    }
  }
};

/** X encoder index (0..15) of the first main-unit encoder, from the configured device order. */
const mainDeviceFirstEncoderIndex = (options?: McuSurfaceOptions) => {
  const deviceKinds = options?.devices ?? ["extender", "main"];
  const index = deviceKinds.indexOf("main");
  return (index >= 0 ? index : 1) * 8;
};

export const pan = (resetPanOnEncoderPush: boolean): EncoderPageConfig => ({
  name: "Pan",
  assignments: (mixerBankChannel) => ({
    displayMode: EncoderDisplayMode.BoostOrCut,
    encoderParameter: mixerBankChannel.mValue.mPan,
    encoderParameterDefault: 0.5,
    pushToggleParameter: mixerBankChannel.mValue.mMonitorEnable,
    pushToggleParameterPrefix: "Mon ",
    onPush: resetPanOnEncoderPush
      ? (context, encoder) => {
          encoder.mEncoderValue.setProcessValue(context, 0.5);
        }
      : undefined,
  }),
  areAssignmentsChannelRelated: true,
});

export const monitor: EncoderPageConfig = {
  name: "Monitor",
  assignments: (mixerBankChannel) => ({
    displayMode: EncoderDisplayMode.Wrap,
    encoderParameter: mixerBankChannel.mValue.mMonitorEnable,
    encoderParameterDefault: 0,
    pushToggleParameter: mixerBankChannel.mValue.mMonitorEnable,
  }),
  areAssignmentsChannelRelated: true,
};

/**
 * Volume view (third page of the PAN group): the encoders control the channel volume and the
 * primary scribble row shows each track's live volume value (the same fader volume display
 * value the second screen uses; peak values keep showing on the second screen).
 */
export const volume: EncoderPageConfig = {
  name: "Volume",
  assignments: (mixerBankChannel) => ({
    displayMode: EncoderDisplayMode.SingleDot,
    encoderParameter: mixerBankChannel.mValue.mVolume,
  }),
  areAssignmentsChannelRelated: true,
  enhanceMapping(encoderPage, _pageGroup, mappingDependencies) {
    const { channelTextManagers, channelElements } = mappingDependencies;

    const showVolumeValues = (context: MR_ActiveDevice) => {
      for (let i = 0; i < channelTextManagers.length; i++) {
        const textManager = channelTextManagers[i];
        if (!textManager) {
          continue;
        }
        textManager.setMainRowShowsFaderValue(context, true);
        const fader = channelElements[i]?.fader;
        if (fader) {
          const value = fader.mSurfaceValue.getDisplayValue(context);
          if (value && value.trim() !== "") {
            textManager.onFaderParameterValueChange(context, value);
          }
        }
      }
    };

    const originalOnActivated = encoderPage.onActivated.bind(encoderPage);
    encoderPage.onActivated = (context: MR_ActiveDevice) => {
      originalOnActivated(context);
      showVolumeValues(context);
    };

    const originalOnDeactivated = encoderPage.onDeactivated.bind(encoderPage);
    encoderPage.onDeactivated = (context: MR_ActiveDevice) => {
      originalOnDeactivated(context);
      for (let i = 0; i < channelTextManagers.length; i++) {
        channelTextManagers[i]?.setMainRowShowsFaderValue(context, false);
      }
    };
  },
};

export const inputGain: EncoderPageConfig = {
  name: "Input Gain",
  assignments: (mixerBankChannel) => ({
    displayMode: EncoderDisplayMode.BoostOrCut,
    encoderParameter: mixerBankChannel.mPreFilter.mGain,
    encoderParameterDefault: 0.5,
  }),
  areAssignmentsChannelRelated: true,
};

export const inputPhase: EncoderPageConfig = {
  name: "Input Phase",
  assignments: (mixerBankChannel) => ({
    displayMode: EncoderDisplayMode.Wrap,
    encoderParameter: mixerBankChannel.mPreFilter.mPhaseSwitch,
    encoderParameterDefault: 0,
    pushToggleParameter: mixerBankChannel.mPreFilter.mPhaseSwitch,
  }),
  areAssignmentsChannelRelated: true,
};

export const lowCut: EncoderPageConfig = {
  name: "Low Cut",
  assignments: (mixerBankChannel) => ({
    displayMode: EncoderDisplayMode.Wrap,
    encoderParameter: mixerBankChannel.mPreFilter.mLowCutFreq,
    encoderParameterDefault: 0,
    pushToggleParameter: mixerBankChannel.mPreFilter.mLowCutOn,
    pushToggleParameterPrefix: "LC ",
  }),
  areAssignmentsChannelRelated: true,
};

export const highCut: EncoderPageConfig = {
  name: "High Cut",
  assignments: (mixerBankChannel) => ({
    displayMode: EncoderDisplayMode.Wrap,
    encoderParameter: mixerBankChannel.mPreFilter.mHighCutFreq,
    encoderParameterDefault: 1,
    pushToggleParameter: mixerBankChannel.mPreFilter.mHighCutOn,
    pushToggleParameterPrefix: "HC ",
  }),
  areAssignmentsChannelRelated: true,
};

interface QuickControlSlotInfo {
  title: string;
  discrete: boolean;
  automatable: boolean;
}

/**
 * Quick Controls of the selected track (first page of the Track group, physical "Page Up" button).
 *
 * Slot metadata (title, continuous/discrete, automatable) is read with DirectAccess on page
 * activation and when the selected track changes. DirectAccess role:
 *  - filter: quick-control slots that are unassigned or not automatable are hidden on the strips
 *    (`ChannelTextManager.setDisplayHidden`); the encoder bindings themselves are fixed at mapping
 *    build time, so slots cannot be compacted — only masked,
 *  - type-aware behaviour: discrete parameters use the `Wrap` LED-ring display and toggle on push,
 *    continuous parameters use `SingleDot` and ignore push.
 * If DirectAccess is unavailable the page falls back to the plain host bindings.
 */
export const trackQuickControls = (hostAccess: MR_HostAccess): EncoderPageConfig => {
  const slotInfos: Array<QuickControlSlotInfo | undefined> = [];

  return {
    name: "Quick Controls",
    assignments: (_mixerChannel, channelIndex) => {
      return {
        encoderParameter:
          hostAccess.mTrackSelection.mMixerChannel.mQuickControls.getByIndex(channelIndex),
        displayMode: EncoderDisplayMode.SingleDot,
        onPush: (context, encoder) => {
          const info = slotInfos[channelIndex];
          if (!info || info.discrete) {
            invertEncoderValueIfOneOrZero(context, encoder);
          }
        },
      };
    },
    areAssignmentsChannelRelated: false,

    enhanceMapping(encoderPage, _pageGroup, mappingDependencies) {
      const { page, globalState, timerUtils, channelElements, channelTextManagers } =
        mappingDependencies;
      const channelCount = channelElements.length;
      let scanCounter = 0;

      // Enumerates the selected track's Quick Controls via DirectAccess. Only called from timer
      // callbacks (DirectAccess is not safe in host callbacks — see the insert-slot scan).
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
          for (let i = 0; i < channelCount; i++) {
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
          const info = slotInfos[i];
          const encoder = channelElements[i]?.encoder;
          const textManager = channelTextManagers[i];
          if (!encoder || !textManager) {
            continue;
          }
          if (!hasInfo) {
            textManager.setDisplayHidden(context, false);
            encoder.displayMode.set(context, EncoderDisplayMode.SingleDot);
            continue;
          }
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
          "quickControlsScan_" + scanId,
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

export const eq = (hostAccess: MR_HostAccess): EncoderPageConfig => {
  const mChannelEQ = hostAccess.mTrackSelection.mMixerChannel.mChannelEQ;

  return {
    name: "Equalizer",
    assignments: [
      mChannelEQ.mBand1,
      mChannelEQ.mBand2,
      mChannelEQ.mBand3,
      mChannelEQ.mBand4,
    ].flatMap<EncoderAssignmentConfig>((band, bandIndex) => [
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
    ]),
    areAssignmentsChannelRelated: false,
  };
};

export const sends = (hostAccess: MR_HostAccess): EncoderPageConfig => {
  const mSends = hostAccess.mTrackSelection.mMixerChannel.mSends;

  return {
    name: "Sends",
    assignments: [
      ...createElements<EncoderAssignmentConfig>(sendSlotsCount, (slotIndex) => {
        const sendSlot = mSends.getByIndex(slotIndex);
        return {
          encoderParameter: sendSlot.mLevel,
          encoderParameterNameBuilder: (title1, title2) =>
            /^\d$/.test(title1) ? `Send ${title1}` : title1,
          displayMode: EncoderDisplayMode.Wrap,
          encoderParameterDefault: 0.7890865802764893,
          pushToggleParameter: sendSlot.mOn,
        };
      }),
      ...createElements<EncoderAssignmentConfig>(sendSlotsCount, (slotIndex) => {
        const sendSlot = mSends.getByIndex(slotIndex);
        return {
          encoderParameter: sendSlot.mPrePost,
          encoderParameterNameBuilder: () => "PreFadr",
          displayMode: EncoderDisplayMode.Wrap,
          encoderParameterDefault: 0,
          pushToggleParameter: sendSlot.mPrePost,
        };
      }),
    ],
    areAssignmentsChannelRelated: false,
  };
};

export const vstQuickControls = (hostAccess: MR_HostAccess): EncoderPageConfig => ({
  name: "VST Quick Controls",
  useDynamicPageName: true, // <-- This tells the EncoderPage to use the page name provided by the plugin (e.g. "ReaComp") instead of the static "VST Quick Controls"
  assignments: () => {
    return {
      encoderParameter:
        hostAccess.mTrackSelection.mMixerChannel.mInstrumentPluginSlot.mParameterBankZone.makeParameterValue(),
      displayMode: EncoderDisplayMode.SingleDot,
      onPush: invertEncoderValueIfOneOrZero,
    };
  },
  areAssignmentsChannelRelated: false,
});

const enum StripEffectType {
  Gate = "mGate",
  Compressor = "mCompressor",
  Tools = "mTools",
  Saturator = "mSaturator",
  Limiter = "mLimiter",
}

let stripEffectAssignments: Record<string, EncoderAssignmentConfig[]> | undefined;
const getStripEffectAssignments = (hostAccess: MR_HostAccess) => {
  const stripEffects =
    hostAccess.mTrackSelection.mMixerChannel.mInsertAndStripEffects.mStripEffects;

  const createAssignments = (stripEffectType: StripEffectType): EncoderAssignmentConfig[] => {
    const stripEffect = stripEffects[stripEffectType];

    const assignments = createElements(8, (): EncoderAssignmentConfig => {
      const parameterValue = stripEffects[stripEffectType].mParameterBankZone.makeParameterValue();
      return {
        encoderParameter: parameterValue,
        displayMode: EncoderDisplayMode.SingleDot,
        onPush: invertEncoderValueIfOneOrZero,
      };
    });

    // Make pushing the last encoder toggle bypass, regardless of its encoder parameter
    const lastAssignment = assignments[7];
    lastAssignment.onPush = undefined;
    lastAssignment.pushToggleParameter = stripEffect.mBypass;

    return assignments;
  };

  if (!stripEffectAssignments) {
    stripEffectAssignments = {
      gate: createAssignments(StripEffectType.Gate),
      compressor: createAssignments(StripEffectType.Compressor),
      tools: createAssignments(StripEffectType.Tools),
      saturator: createAssignments(StripEffectType.Saturator),
      limiter: createAssignments(StripEffectType.Limiter),
    };
  }

  return stripEffectAssignments;
};

export const stripEffects = (hostAccess: MR_HostAccess): EncoderPageConfig => {
  const stripEffectAssignments = getStripEffectAssignments(hostAccess);

  return {
    name: "Channel Strip",
    assignments: [
      ...stripEffectAssignments.gate,
      ...stripEffectAssignments.compressor,
      ...stripEffectAssignments.tools,
      ...stripEffectAssignments.saturator,
      ...stripEffectAssignments.limiter,
    ],
    areAssignmentsChannelRelated: false,
  };
};

const makeStripEffectEncoderPageConfig = (
  name: string,
  assignments: EncoderAssignmentConfig[],
): EncoderPageConfig => {
  return {
    name,
    assignments,
    areAssignmentsChannelRelated: false,
  };
};

export const stripEffectGate = (hostAccess: MR_HostAccess) =>
  makeStripEffectEncoderPageConfig("Gate", getStripEffectAssignments(hostAccess)["gate"]);

export const stripEffectCompressor = (hostAccess: MR_HostAccess) =>
  makeStripEffectEncoderPageConfig(
    "Compressor",
    getStripEffectAssignments(hostAccess)["compressor"],
  );

export const stripEffectTools = (hostAccess: MR_HostAccess) =>
  makeStripEffectEncoderPageConfig("Tools", getStripEffectAssignments(hostAccess)["tools"]);

export const stripEffectSaturator = (hostAccess: MR_HostAccess) =>
  makeStripEffectEncoderPageConfig("Saturator", getStripEffectAssignments(hostAccess)["saturator"]);

export const stripEffectLimiter = (hostAccess: MR_HostAccess) =>
  makeStripEffectEncoderPageConfig("Limiter", getStripEffectAssignments(hostAccess)["limiter"]);

export const focusedInsertEffect = (
  hostAccess: MR_HostAccess,
  options?: McuSurfaceOptions,
): EncoderPageConfig => {
  const insertEffectsViewer = hostAccess.mTrackSelection.mMixerChannel.mInsertAndStripEffects
    .makeInsertEffectViewer("Inserts")
    .followPluginWindowInFocus()
    .excludeEmptySlots();
  const parameterBankZone = insertEffectsViewer.mParameterBankZone;
  // Do NOT call `parameterBankZone.setWrapAround(false)`: on Cubase 16 it makes the bank zone fall
  // back from the plugin's Remote Control Editor pages to the raw parameter list (Frequency: 44
  // pages of odd parameters instead of the 28 RCE pages). The default wraps at the ends.

  const deviceKinds = options?.devices ?? ["extender", "main"];
  const isExtenderChannel = (channelIndex: number) =>
    deviceKinds[Math.floor(channelIndex / 8)] === "extender";

  // On the extender (XS) unit, the first three encoders control the current plugin's On / Bypass /
  // Edit values; the main unit (X) shows the plugin's parameters (8 per bank).
  const extenderAssignments: EncoderAssignmentConfig[] = [
    {
      encoderParameter: insertEffectsViewer.mOn,
      displayMode: EncoderDisplayMode.Wrap,
      pushToggleParameter: insertEffectsViewer.mOn,
    },
    {
      encoderParameter: insertEffectsViewer.mBypass,
      displayMode: EncoderDisplayMode.Wrap,
      pushToggleParameter: insertEffectsViewer.mBypass,
    },
    {
      encoderParameter: insertEffectsViewer.mEdit,
      displayMode: EncoderDisplayMode.Wrap,
      pushToggleParameter: insertEffectsViewer.mEdit,
    },
  ];

  // Scrub-paging state for the Plug-In page: toggled by the SCRUB button while the page is
  // active; enables the wheel's parameter-bank paging and suppresses the host Jog/Nudge/Zoom
  // commands (see `jogWheelActive`).
  let scrubModeEnabled = false;

  return {
    name: "Plugin",
    assignments: (_channel, channelIndex) => {
      if (isExtenderChannel(channelIndex)) {
        if (channelIndex % 8 === 7) {
          // Encoder 8 on the XS adjusts the Cubase UI scaling (see enhanceMapping); the rotating
          // logic lives there, this entry only provides the fixed label shown in the strip. The
          // default (dummy) host-value binding must stay in place: it displaces the Pan binding of
          // the previously active encoder page, so the encoder has no host side effect here.
          return {
            displayMode: EncoderDisplayMode.SingleDot,
            encoderParameterNameBuilder: () => "Scale",
          };
        }
        return (
          extenderAssignments[channelIndex % 8] ?? { displayMode: EncoderDisplayMode.SingleDot }
        );
      }
      const parameterValue = parameterBankZone.makeParameterValue();
      return {
        encoderParameter: parameterValue,
        displayMode: EncoderDisplayMode.SingleDot,
        onPush: invertEncoderValueIfOneOrZero,
      };
    },
    areAssignmentsChannelRelated: false,
    usesJogWheel: true,
    jogWheelActive: () => scrubModeEnabled,

    enhanceMapping(encoderPage, pageGroup, mappingDependencies) {
      const { page, mainDevices, globalState, timerUtils } = mappingDependencies;
      const subPages = encoderPage.subPages;
      const actions = parameterBankZone.mAction;
      const viewerActions = insertEffectsViewer.mAction;

      let currentPluginName = "";
      let currentSlotTitle = "";
      let lastMapping: MR_ActiveMapping | undefined;
      let pageActivatedAt = 0;

      // --- Cubase UI scaling on the XS encoder 8 (track 8) --------------------------------------
      // Turning the 8th encoder of the first extender unit triggers Cubase's "User Interface
      // Scaling: Increase / Decrease" key commands (category "Windows"), which scale the Cubase UI
      // (and its plugin windows, depending on Cubase's plugin-window scaling setting). The MIDI
      // Remote API cannot execute command bindings programmatically, so the commands are bound to
      // hidden surface variables that are pulsed from here. Cubase does not expose the absolute
      // scaling value to scripts; the strip therefore counts the steps taken since script load.
      // The encoder's own surface value (`mEncoderValue`) is the input source: on this page it is
      // bound to the usual dummy "unassigned" host value (no host side effect), so the surface
      // value follows the relative encoder and fires `mOnProcessValueChange`.
      let xsScaleEncoderIndex = -1;
      let xsScaleEncoderDevice: Device | undefined;
      {
        let channelCursor = 0;
        for (const device of mappingDependencies.devices) {
          if (!(device instanceof MainDevice) && !xsScaleEncoderDevice) {
            xsScaleEncoderDevice = device;
            xsScaleEncoderIndex = channelCursor + 7;
          }
          channelCursor += device.channelElements.length;
        }
      }
      // Extender encoders listen on CC 16..23 (8th encoder = CC 23).
      const xsScaleEncoderCC = 16 + 7;
      let uiScaleTriggerCounter = 0;
      let uiScaleIncreaseVariable: MR_SurfaceCustomValueVariable | undefined;
      let uiScaleDecreaseVariable: MR_SurfaceCustomValueVariable | undefined;

      const scaleSurface = xsScaleEncoderDevice?.surface ?? mainDevices[0]?.surface;
      if (scaleSurface) {
        uiScaleIncreaseVariable = scaleSurface.makeCustomValueVariable("uiScaleIncreaseTrigger");
        uiScaleDecreaseVariable = scaleSurface.makeCustomValueVariable("uiScaleDecreaseTrigger");
        page.makeCommandBinding(
          uiScaleIncreaseVariable,
          "Windows",
          "User Interface Scaling: Increase",
        );
        page.makeCommandBinding(
          uiScaleDecreaseVariable,
          "Windows",
          "User Interface Scaling: Decrease",
        );
      }

      const triggerUiScaleCommand = (context: MR_ActiveDevice, up: boolean, delay: number) => {
        const variable = up ? uiScaleIncreaseVariable : uiScaleDecreaseVariable;
        if (!variable) {
          return;
        }
        const triggerId = ++uiScaleTriggerCounter;
        const triggerName = up ? "increase" : "decrease";
        timerUtils.setTimeout(
          context,
          "uiScaleTrigger_" + triggerId,
          (timeoutContext) => {
            console.log("[ui-scale] pulse " + triggerName + " #" + triggerId);
            variable.setProcessValue(timeoutContext, 1);
            timerUtils.setTimeout(
              timeoutContext,
              "uiScaleTriggerReset_" + triggerId,
              (resetContext) => {
                variable.setProcessValue(resetContext, 0);
              },
              0.075,
            );
          },
          delay,
        );
      };

      // Static "Scale" label on the XS strip while the Plug-In page is active. The host-bound dummy
      // encoder value produces meaningless display-value changes on turns, so value popups are
      // suppressed for this channel while active (no value/counter is shown — Cubase does not expose
      // the actual scaling value, bug log P6).
      const setUiScaleDisplay = (context: MR_ActiveDevice, active: boolean) => {
        if (xsScaleEncoderIndex < 0) {
          return;
        }
        const textManager = mappingDependencies.channelTextManagers[xsScaleEncoderIndex];
        if (!textManager) {
          return;
        }
        textManager.setParameterValueDisplaySuppressed(context, active);
        if (active) {
          textManager.onParameterTitleChange(context, "UI", "Scale");
        }
      };

      // Input source: a `RelativeSignedBitCCHandler` shadow variable bound to the XS encoder 8's raw
      // CC 23 on the extender input port (the same proven mechanism the jog wheel uses on CC 60).
      // Reading the encoder element's own host-bound value (`mEncoderValue`) was tried in build 4
      // (`6B72A468…907E`): on the Plug-In page it is bound to the dummy "unassigned" host value, so
      // its callback only fired in bursts (no per-detent feedback → overshoot, directions fighting).
      // The shadow variable sees every CC message directly. Do NOT skip the dummy value binding
      // (build 2: the previous page's Pan binding stayed active) and never read callback slots back
      // (build 3: DukValue crash).
      const scaleEncoder =
        xsScaleEncoderIndex >= 0
          ? mappingDependencies.channelElements[xsScaleEncoderIndex]?.encoder
          : undefined;
      console.log(
        "[ui-scale] setup: xsIndex=" +
          xsScaleEncoderIndex +
          " extender=" +
          Boolean(xsScaleEncoderDevice) +
          " encoder=" +
          Boolean(scaleEncoder) +
          " commandBindings=" +
          Boolean(uiScaleIncreaseVariable && uiScaleDecreaseVariable),
      );
      if (scaleSurface && xsScaleEncoderDevice) {
        // Input: raw CC 23 via an absolute binding. Hardware measurement (2026-12-19, Pro XS):
        // the XS encoder sends ONE CC message per TWO physical detents — CC value 1 for clockwise,
        // 65 for counter-clockwise (pan on that encoder also moves every two detents; every binding
        // on CC 23 receives the same events, so the XS itself emits them at half rate). There is no
        // event on the odd detent, so one step per physical detent is not possible (build 11 tried
        // two pulses per CC unit: the scale then jumped two steps on the second detent). Decode the
        // CC value as 1..63 → +(raw), 65..127 → -(raw - 64) (0/64 ignored) and trigger one scaling
        // pulse per CC unit — one scale step per CC event, never a double jump.
        const scaleRaw = scaleSurface.makeCustomValueVariable("uiScaleEncoderRaw");
        scaleRaw.mMidiBinding
          .setInputPort(xsScaleEncoderDevice.ports.input)
          .bindToControlChange(0, xsScaleEncoderCC)
          .setTypeAbsolute();
        scaleRaw.mOnProcessValueChange = (context, value) => {
          const raw = Math.round(value * 0x7f);
          let delta = 0;
          if (raw >= 1 && raw <= 63) {
            delta = raw;
          } else if (raw >= 65 && raw <= 127) {
            delta = -(raw - 64);
          }
          const active = encoderPage.isActive.get(context);
          console.log(
            "[ui-scale] raw=" + raw + " delta=" + delta + " (active=" + active + ")",
          );
          if (delta === 0 || !active) {
            return;
          }
          const up = delta > 0;
          const steps = Math.abs(delta);
          for (let i = 0; i < steps; i++) {
            triggerUiScaleCommand(context, up, i * 0.15);
          }
        };
      }

      const setBannerState = (context: MR_ActiveDevice) => {
        const suffix = currentSlotTitle ? " - Insert " + currentSlotTitle : "";
        globalState.activeEncoderPageBannerSuffix.set(context, suffix);
        const sanitized = (currentPluginName || "Plugin").replace(/[^\x00-\x7F]/g, "");
        globalState.activeEncoderPageName.set(context, sanitized);
      };
      // Dedicated sub page area gating the jog-wheel parameter-bank paging on the Plug-In page:
      // active only while the page is active AND the Scrub mode is enabled.
      const wheelPagingArea = page.makeSubPageArea("Plugin Wheel Paging");
      const wheelPagingDisabled = wheelPagingArea.makeSubPage("Plugin Wheel Paging Off");
      const wheelPagingEnabled = wheelPagingArea.makeSubPage("Plugin Wheel Paging On");
      const mainJogWheel = mainDevices[0]?.controlSectionElements.jogWheel;
      if (mainJogWheel) {
        page
          .makeActionBinding(mainJogWheel.mJogLeftValue, actions.mPrevBank)
          .setSubPage(wheelPagingEnabled);
        page
          .makeActionBinding(mainJogWheel.mJogRightValue, actions.mNextBank)
          .setSubPage(wheelPagingEnabled);
      }
      const setWheelPaging = (mapping: MR_ActiveMapping, enabled: boolean) => {
        try {
          (enabled ? wheelPagingEnabled : wheelPagingDisabled).mAction.mActivate.trigger(mapping);
        } catch (error) {
          // ignore trigger errors
        }
      };
      // Scans the DirectAccess insert-slot tree of the selected track (occupied slot titles; used
      // to wrap backwards to the last occupied slot). Only call from timer callbacks.
      interface InsertSlotScanResult {
        lastOccupiedTitle: string | null;
        /** Titles (slot numbers as strings) of all occupied slots, in slot order. */
        occupiedTitles: string[];
      }
      const scanInsertSlots = (mapping: MR_ActiveMapping): InsertSlotScanResult => {
        const result: InsertSlotScanResult = { lastOccupiedTitle: null, occupiedTitles: [] };
        try {
          const da = page.mHostAccess.makeDirectAccess(
            page.mHostAccess.mTrackSelection.mMixerChannel,
          );
          da.activate(mapping);
          const base = da.getBaseObjectID(mapping);
          const childCount = da.getNumberOfChildObjects(mapping, base);
          let insertsId: number | undefined;
          for (let i = 0; i < childCount; i++) {
            const id = da.getChildObjectID(mapping, base, i);
            if (da.getObjectTypeName(mapping, id) === "Inserts") {
              insertsId = id;
              break;
            }
          }
          if (typeof insertsId === "number") {
            const slotCount = da.getNumberOfChildObjects(mapping, insertsId);
            for (let s = 0; s < slotCount; s++) {
              const sid = da.getChildObjectID(mapping, insertsId, s);
              const title = da.getObjectTitle(mapping, sid);
              if (da.getNumberOfChildObjects(mapping, sid) > 0) {
                result.occupiedTitles.push(title);
                result.lastOccupiedTitle = title;
              }
            }
          }
        } catch (error) {
          // ignore DA errors; the reverse wrap is unavailable then
        }
        return result;
      };

      insertEffectsViewer.mOnTitleChange = (context, mapping, title) => {
        lastMapping = mapping;
        currentSlotTitle = title || "";
        if (encoderPage.isActive.get(context)) {
          setBannerState(context);
        }
      };
      insertEffectsViewer.mOnChangePluginIdentity = (
        context,
        mapping,
        pluginName,
        pluginVendor,
        pluginVersion,
        formatVersion,
      ) => {
        lastMapping = mapping;
        currentPluginName = pluginName || "";
        if (encoderPage.isActive.get(context)) {
          setBannerState(context);
        }
      };
      // Plug-In button: switch to the next insert slot (plugin) of the selected track.
      // Shift + Plug-In: switch to the previous insert slot. The viewer does not wrap on its own,
      // so both ends are handled here after a short delay (the host applies mNext/mPrev
      // asynchronously):
      //  - at the end (title unchanged after "next"): mReset jumps to the first plugin.
      //  - at the start (title unchanged after "prev"): walk forward to the last occupied slot
      //    (from the DirectAccess slot list) by triggering mNext repeatedly - first as a burst
      //    (all remaining steps at once), then one step at a time if the host coalesced them.
      let reverseWrapTarget: string | null = null;
      let reverseWrapAttempts = 0;

      const stepReverseWrap = (context: MR_ActiveDevice) => {
        if (reverseWrapTarget === null || !lastMapping) {
          return;
        }
        if (currentSlotTitle === reverseWrapTarget) {
          reverseWrapTarget = null;
          return;
        }
        if (reverseWrapAttempts >= 20) {
          reverseWrapTarget = null;
          return;
        }
        reverseWrapAttempts++;
        viewerActions.mNext.trigger(lastMapping);
        // A unique timeout ID per attempt: the timer tick deletes the entry after invoking the
        // callback, which would remove a timeout re-registered under the same ID.
        timerUtils.setTimeout(
          context,
          "pluginSlotReverseWrap_" + reverseWrapAttempts,
          (timeoutContext) => stepReverseWrap(timeoutContext),
          0.25,
        );
      };

      const scheduleWrapCheck = (
        context: MR_ActiveDevice,
        mapping: MR_ActiveMapping,
        beforeTitle: string,
        isPrev: boolean,
      ) => {
        timerUtils.setTimeout(
          context,
          "pluginSlotWrapCheck",
          (timeoutContext) => {
            if (currentSlotTitle !== beforeTitle) {
              return;
            }
            if (!isPrev) {
              viewerActions.mReset.trigger(mapping);
              return;
            }
            const info = scanInsertSlots(mapping);
            if (info.lastOccupiedTitle !== null && info.lastOccupiedTitle !== currentSlotTitle) {
              reverseWrapTarget = info.lastOccupiedTitle;
              reverseWrapAttempts = 0;
              const currentOrdinal = info.occupiedTitles.indexOf(currentSlotTitle);
              const targetOrdinal = info.occupiedTitles.indexOf(info.lastOccupiedTitle);
              const steps =
                currentOrdinal >= 0 && targetOrdinal > currentOrdinal
                  ? targetOrdinal - currentOrdinal
                  : 1;
              if (steps > 1) {
                for (let i = 0; i < steps; i++) {
                  viewerActions.mNext.trigger(mapping);
                }
                timerUtils.setTimeout(
                  timeoutContext,
                  "pluginSlotReverseBurstCheck",
                  (checkContext) => {
                    stepReverseWrap(checkContext);
                  },
                  0.3,
                );
              } else {
                stepReverseWrap(timeoutContext);
              }
            }
          },
          0.15,
        );
      };
      for (const button of pageGroup.activatorButtons) {
        for (const subPage of [subPages.default, subPages.flip]) {
          page.makeActionBinding(button.mSurfaceValue, viewerActions.mNext).setSubPage(subPage);
        }
        for (const subPage of [subPages.defaultShift, subPages.flipShift]) {
          page.makeActionBinding(button.mSurfaceValue, viewerActions.mPrev).setSubPage(subPage);
        }

        // Observe presses (for the wrap-around check) without touching the action bindings.
        button.addPressCallback((context) => {
          if (!encoderPage.isActive.get(context)) {
            return;
          }
          if (performance.now() - pageActivatedAt < 100) {
            // This press was the one that just activated the page.
            return;
          }
          const isPrev = Boolean(globalState.isShiftModeActive.get(context));
          if (lastMapping) {
            scheduleWrapCheck(context, lastMapping, currentSlotTitle, isPrev);
          }
        });
      }

      // Map channel navigation buttons to parameter bank navigation
      for (const device of mainDevices) {
        const channelButtons = device.controlSectionElements.buttons.navigation.channel;

        for (const subPage of mappingDependencies.options.mapChannelButtonsToParameterPageNavigation
          ? [subPages.default, subPages.flip]
          : [subPages.defaultShift, subPages.flipShift]) {
          page
            .makeActionBinding(channelButtons.left.mSurfaceValue, actions.mPrevBank)
            .setSubPage(subPage);
          page
            .makeActionBinding(channelButtons.right.mSurfaceValue, actions.mNextBank)
            .setSubPage(subPage);
        }

        if (device === mainDevices[0]) {
          // Scrub wheel: while the Plug-In page is active AND the Scrub mode is enabled, the
          // wheel pages through the plugin's parameter banks. The host action is driven by the
          // action bindings on the "Plugin Wheel Paging On" sub page (see setWheelPaging); the
          // Jog Wheel sub page area itself is switched to its binding-less override sub page while
          // this page is active (see applyJogOverride), so no Jog/Nudge commands fire on the wheel.
          const scrubButton = device.controlSectionElements.buttons.scrub;
          if (scrubButton) {
            scrubButton.addPressCallback((context) => {
              if (!encoderPage.isActive.get(context)) {
                return;
              }
              scrubModeEnabled = !scrubModeEnabled;
              // Mirror the LED state of the Scrub/Jog toggle and gate the wheel paging.
              scrubButton.setLedValue(context, scrubModeEnabled ? 1 : 0);
              if (lastMapping) {
                setWheelPaging(lastMapping, scrubModeEnabled);
              }
            });
          }
        }
      }

      const originalOnActivated = encoderPage.onActivated.bind(encoderPage);
      encoderPage.onActivated = (context: MR_ActiveDevice) => {
        pageActivatedAt = performance.now();
        originalOnActivated(context);
        if (lastMapping) {
          setWheelPaging(lastMapping, scrubModeEnabled);
        }
        for (const device of mainDevices) {
          device.controlSectionElements.buttons.scrub?.setLedValue(
            context,
            scrubModeEnabled ? 1 : 0,
          );
        }
        setBannerState(context);
        setUiScaleDisplay(context, true);
        console.log("[ui-scale] plugin page activated");
      };

      const originalOnDeactivated = encoderPage.onDeactivated.bind(encoderPage);
      encoderPage.onDeactivated = (context: MR_ActiveDevice) => {
        originalOnDeactivated(context);
        if (lastMapping) {
          setWheelPaging(lastMapping, false);
        }
        scrubModeEnabled = false;
        // Restore the SCRUB button LED to the actual Scrub/Jog wheel mode.
        for (const device of mainDevices) {
          device.controlSectionElements.buttons.scrub?.setLedValue(
            context,
            jogWheelState.mode === "jog" ? 1 : 0,
          );
        }
        globalState.activeEncoderPageBannerSuffix.set(context, "");
        setUiScaleDisplay(context, false);
        if (xsScaleEncoderIndex >= 0) {
          const textManager = mappingDependencies.channelTextManagers[xsScaleEncoderIndex];
          if (textManager) {
            textManager.setParameterNameBuilder(undefined);
            textManager.onParameterTitleChange(context, " ", " ");
          }
        }
      };
    },
  };
};
export const focusedQuickControls = (hostAccess: MR_HostAccess): EncoderPageConfig => ({
  name: "Focused Quick Controls",
  assignments: (_mixerChannel, channelIndex) => {
    return {
      encoderParameter: hostAccess.mFocusedQuickControls.getByIndex(channelIndex),
      displayMode: EncoderDisplayMode.SingleDot,
      onPush: invertEncoderValueIfOneOrZero,
    };
  },
  areAssignmentsChannelRelated: false,
});

export const sendSlot = (slotId: number): EncoderPageConfig => ({
  name: "Send Slot",
  assignments: (channel) => {
    const sendSlot = channel.mSends.getByIndex(slotId);

    return {
      encoderParameter: sendSlot.mLevel,
      encoderParameterNameBuilder: (title1, title2) =>
        /^\d$/.test(title1) ? `Send ${title1}` : title1,
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameterDefault: 0.7890865802764893,
      pushToggleParameter: sendSlot.mOn,
    };
  },
  areAssignmentsChannelRelated: true,
});

export const cue = (slotId: number): EncoderPageConfig => ({
  name: "Cue",
  assignments: (channel) => {
    const cueSlot = channel.mCueSends.getByIndex(slotId);

    return {
      encoderParameter: cueSlot.mLevel,
      encoderParameterNameBuilder: (title1) => title1,
      displayMode: EncoderDisplayMode.Wrap,
      encoderParameterDefault: 0.7890865802764893,
      pushToggleParameter: cueSlot.mOn,
    };
  },
  areAssignmentsChannelRelated: true,
});

export const allAvailableCuePages = createElements(mDefaults.getMaxControlRoomCueChannels(), cue);
