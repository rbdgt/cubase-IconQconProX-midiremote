import { mDefaults } from "midiremote_api_v1";
import {
  EncoderAssignmentConfig,
  EncoderMappingDependencies,
  EncoderPage,
  EncoderPageConfig,
} from "./EncoderPage";
import { EncoderDisplayMode, LedPushEncoder } from "/decorators/surface-elements/LedPushEncoder";
import type { McuSurfaceOptions } from "/engine/mcu/options";
import { createElements } from "/util";

const sendSlotsCount = mDefaults.getNumberOfSendSlots();

const invertEncoderValueIfOneOrZero = (context: MR_ActiveDevice, encoder: LedPushEncoder) => {
  const encoderValue = encoder.mEncoderValue.getProcessValue(context);
  if (encoderValue === 0 || encoderValue === 1) {
    encoder.mEncoderValue.setProcessValue(context, 1 - encoderValue);
  }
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

export const trackQuickControls = (hostAccess: MR_HostAccess): EncoderPageConfig => ({
  name: "Track Quick Controls",
  assignments: (mixerBankChannel, channelIndex) => {
    return {
      encoderParameter:
        hostAccess.mTrackSelection.mMixerChannel.mQuickControls.getByIndex(channelIndex),
      displayMode: EncoderDisplayMode.SingleDot,
      onPush: invertEncoderValueIfOneOrZero,
    };
  },
  areAssignmentsChannelRelated: false,
});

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

  return {
    name: "Plugin",
    assignments: (_channel, channelIndex) => {
      if (isExtenderChannel(channelIndex)) {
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

    enhanceMapping(encoderPage, pageGroup, mappingDependencies) {
      const { page, mainDevices, globalState, timerUtils } = mappingDependencies;
      const subPages = encoderPage.subPages;
      const actions = parameterBankZone.mAction;
      const viewerActions = insertEffectsViewer.mAction;

      let currentPluginName = "";
      let currentSlotTitle = "";
      let lastMapping: MR_ActiveMapping | undefined;
      let pageActivatedAt = 0;

      const setBannerState = (context: MR_ActiveDevice) => {
        const suffix = currentSlotTitle ? " - Insert " + currentSlotTitle : "";
        globalState.activeEncoderPageBannerSuffix.set(context, suffix);
        const sanitized = (currentPluginName || "Plugin").replace(/[^\x00-\x7F]/g, "");
        console.log(
          "[plugin-page] banner suffix -> " +
            JSON.stringify(suffix) +
            ", plugin -> " +
            JSON.stringify(sanitized),
        );
        globalState.activeEncoderPageName.set(context, sanitized);
      };

      // Scans the DirectAccess insert-slot tree of the selected track.
      interface InsertSlotScanResult {
        lastOccupiedTitle: string | null;
        /** 0-based index of the last occupied slot within the Inserts children. */
        lastOccupiedSlotIndex: number;
        /** 0-based order of the last occupied slot among the occupied slots only. */
        lastOccupiedOrdinal: number;
        occupiedCount: number;
      }

      const scanInsertSlots = (mapping: MR_ActiveMapping, verbose: boolean): InsertSlotScanResult => {
        const result: InsertSlotScanResult = {
          lastOccupiedTitle: null,
          lastOccupiedSlotIndex: -1,
          lastOccupiedOrdinal: -1,
          occupiedCount: 0,
        };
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
          if (verbose) {
            console.log(
              "[plugin-page] DA base=" + base + " children=" + childCount + " inserts=" + insertsId,
            );
          }
          if (typeof insertsId === "number") {
            const slotCount = da.getNumberOfChildObjects(mapping, insertsId);
            if (verbose) console.log("[plugin-page] DA inserts has " + slotCount + " slots");
            for (let s = 0; s < slotCount; s++) {
              const sid = da.getChildObjectID(mapping, insertsId, s);
              const title = da.getObjectTitle(mapping, sid);
              const children = da.getNumberOfChildObjects(mapping, sid);
              if (children > 0) {
                result.occupiedCount++;
                result.lastOccupiedOrdinal = result.occupiedCount - 1;
                result.lastOccupiedSlotIndex = s;
                result.lastOccupiedTitle = title;
              }
              if (verbose) {
                console.log(
                  "[plugin-page] DA slot[" +
                    s +
                    "] id=" +
                    sid +
                    " type=" +
                    da.getObjectTypeName(mapping, sid) +
                    " title=" +
                    JSON.stringify(title) +
                    " uniqueName=" +
                    JSON.stringify(da.getObjectUniqueName(mapping, sid)) +
                    " children=" +
                    children,
                );
              }
            }
          }
        } catch (error) {
          console.log("[plugin-page] DA error: " + String(error));
        }
        return result;
      };

      // TEMPORARY diagnostics: inspect the DirectAccess insert-slot tree (for an "Insert N" label).
      let slotTreeLogs = 0;
      const logSlotTree = (mapping: MR_ActiveMapping) => {
        if (slotTreeLogs >= 3) return;
        slotTreeLogs++;
        scanInsertSlots(mapping, true);
        if (slotTreeLogs === 1) {
          // TEMP probe: what does accessSlotAtIndex() address?
          for (let k = 0; k <= 16; k++) {
            try {
              const viewer = insertEffectsViewer.accessSlotAtIndex(k);
              console.log(
                "[plugin-page] accessSlotAtIndex(" + k + ") runtimeID=" + viewer.getRuntimeID(mapping),
              );
            } catch (error) {
              console.log(
                "[plugin-page] accessSlotAtIndex(" + k + ") error: " + String(error),
              );
            }
          }
        }
      };

      // TEMPORARY diagnostics (plugin-page): learn what the viewer callbacks provide.
      insertEffectsViewer.mOnTitleChange = (context, mapping, title) => {
        lastMapping = mapping;
        currentSlotTitle = title || "";
        console.log("[plugin-page] viewer title: " + JSON.stringify(title));
        if (encoderPage.isActive.get(context)) {
          setBannerState(context);
          logSlotTree(mapping);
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
        console.log(
          "[plugin-page] plugin identity: " +
            JSON.stringify(pluginName) +
            " vendor=" +
            JSON.stringify(pluginVendor) +
            " version=" +
            JSON.stringify(pluginVersion) +
            " format=" +
            JSON.stringify(formatVersion),
        );
        if (encoderPage.isActive.get(context)) {
          setBannerState(context);
        }
        logSlotTree(mapping);
      };

      // Plug-In button: switch to the next insert slot (plugin) of the selected track.
      // Shift + Plug-In: switch to the previous insert slot. The viewer does not wrap on its own,
      // so both ends are handled here after a short delay (the host applies mNext/mPrev
      // asynchronously):
      //  - at the end (title unchanged after "next"): mReset jumps to the first plugin.
      //  - at the start (title unchanged after "prev"): try an indexed jump to the last occupied
      //    slot (accessSlotAtIndex viewer + mReset, `tryIndexedReverseWrap`) and fall back to
      //    walking forward to it (from the DirectAccess slot list) via mNext triggers.
      let reverseWrapTarget: string | null = null;
      let reverseWrapAttempts = 0;

      const stepReverseWrap = (context: MR_ActiveDevice) => {
        if (reverseWrapTarget === null || !lastMapping) {
          return;
        }
        if (currentSlotTitle === reverseWrapTarget) {
          console.log(
            "[plugin-page] wrap prev: reached " + JSON.stringify(currentSlotTitle),
          );
          reverseWrapTarget = null;
          return;
        }
        if (reverseWrapAttempts >= 20) {
          console.log(
            "[plugin-page] wrap prev: gave up, title=" + JSON.stringify(currentSlotTitle),
          );
          reverseWrapTarget = null;
          return;
        }
        reverseWrapAttempts++;
        console.log(
          "[plugin-page] wrap prev: step " +
            reverseWrapAttempts +
            " from " +
            JSON.stringify(currentSlotTitle),
        );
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

      // Tries to jump directly to the target slot with a viewer created via `accessSlotAtIndex()`:
      // triggering `mReset` on such a viewer may select its own slot. Falls back to the walk when
      // none of the candidate index bases hits the target slot.
      const tryIndexedReverseWrap = (
        context: MR_ActiveDevice,
        mapping: MR_ActiveMapping,
        candidates: number[],
        candidateIndex: number,
      ) => {
        if (reverseWrapTarget === null) {
          return;
        }
        if (currentSlotTitle === reverseWrapTarget) {
          console.log(
            "[plugin-page] wrap prev: indexed jump OK, title=" + JSON.stringify(currentSlotTitle),
          );
          reverseWrapTarget = null;
          return;
        }
        if (candidateIndex < candidates.length) {
          const index = candidates[candidateIndex];
          console.log(
            "[plugin-page] wrap prev: indexed jump try idx=" +
              index +
              " now=" +
              JSON.stringify(currentSlotTitle),
          );
          try {
            const indexedViewer = insertEffectsViewer.accessSlotAtIndex(index);
            indexedViewer.mAction.mReset.trigger(mapping);
          } catch (error) {
            console.log("[plugin-page] wrap prev: indexed jump error: " + String(error));
          }
          timerUtils.setTimeout(
            context,
            "pluginSlotReverseJump_" + candidateIndex,
            (timeoutContext) =>
              tryIndexedReverseWrap(timeoutContext, mapping, candidates, candidateIndex + 1),
            0.35,
          );
          return;
        }
        console.log("[plugin-page] wrap prev: indexed jump failed -> walk");
        stepReverseWrap(context);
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
            console.log(
              "[plugin-page] wrap check: dir=" +
                (isPrev ? "prev" : "next") +
                " before=" +
                JSON.stringify(beforeTitle) +
                " now=" +
                JSON.stringify(currentSlotTitle),
            );
            if (currentSlotTitle !== beforeTitle) {
              return;
            }
            if (!isPrev) {
              console.log("[plugin-page] at end -> mReset");
              viewerActions.mReset.trigger(mapping);
              return;
            }
            const info = scanInsertSlots(mapping, false);
            console.log(
              "[plugin-page] at start -> wrap prev, last=" +
                JSON.stringify(info.lastOccupiedTitle) +
                " slotIndex=" +
                info.lastOccupiedSlotIndex +
                " ordinal=" +
                info.lastOccupiedOrdinal +
                " occupied=" +
                info.occupiedCount,
            );
            if (
              info.lastOccupiedTitle !== null &&
              info.lastOccupiedTitle !== currentSlotTitle
            ) {
              reverseWrapTarget = info.lastOccupiedTitle;
              reverseWrapAttempts = 0;
              const candidates = [
                info.lastOccupiedSlotIndex,
                info.lastOccupiedSlotIndex + 1,
                info.lastOccupiedOrdinal,
              ];
              tryIndexedReverseWrap(timeoutContext, mapping, candidates, 0);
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
          console.log(
            "[plugin-page] press dir=" +
              (isPrev ? "prev" : "next") +
              ", before=" +
              JSON.stringify(currentSlotTitle),
          );
          if (lastMapping) {
            scheduleWrapCheck(context, lastMapping, currentSlotTitle, isPrev);
          } else {
            console.log("[plugin-page] no mapping captured - wrap check skipped");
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
      }

      // Light up the channel navigation buttons ("page" buttons) while the Plug-In page is active:
      // on this page they page through the plugin's parameter banks.
      const setChannelButtonLeds = (context: MR_ActiveDevice, value: number) => {
        console.log(
          "[plugin-page] channel LEDs value=" + value + " (devices=" + mainDevices.length + ")",
        );
        for (const device of mainDevices) {
          const channelButtons = device.controlSectionElements.buttons.navigation.channel;
          const leftNote = channelButtons.left.getNote();
          const rightNote = channelButtons.right.getNote();
          console.log(
            "[plugin-page] channel LEDs value=" +
              value +
              " leftNote=" +
              leftNote +
              " rightNote=" +
              rightNote,
          );
          channelButtons.left.setLedValue(context, value);
          channelButtons.right.setLedValue(context, value);
          // Raw duplicate as a diagnostic.
          if (typeof leftNote === "number") {
            device.ports.output.sendNoteOn(context, leftNote, value);
          }
          if (typeof rightNote === "number") {
            device.ports.output.sendNoteOn(context, rightNote, value);
          }
        }
      };

      const originalOnActivated = encoderPage.onActivated.bind(encoderPage);
      encoderPage.onActivated = (context: MR_ActiveDevice) => {
        console.log("[plugin-page] onActivated (devices=" + mainDevices.length + ")");
        pageActivatedAt = performance.now();
        originalOnActivated(context);
        setChannelButtonLeds(context, 1);
        setBannerState(context);
      };

      const originalOnDeactivated = encoderPage.onDeactivated.bind(encoderPage);
      encoderPage.onDeactivated = (context: MR_ActiveDevice) => {
        console.log("[plugin-page] onDeactivated -> channel LEDs off");
        originalOnDeactivated(context);
        setChannelButtonLeds(context, 0);
        globalState.activeEncoderPageBannerSuffix.set(context, "");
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
