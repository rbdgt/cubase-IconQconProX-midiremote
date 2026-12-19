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
import { jogWheelSubPages } from "../control";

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
      let currentBank = 1;
      // Number of parameter banks of the current plugin; 0 = not learned yet.
      let currentBankCount = 0;
      // Titles & normalized values of the 8 main-unit encoders form the page content signature
      // used to detect bank wrap/clamp; firstPageSig is the signature of the first parameter bank.
      const mainTitles: string[] = [];
      const mainEncoders: MR_SurfaceValue[] = [];
      let firstPageSig: string | null = null;
      let pendingBankCheck: {
        previousBank: number;
        delta: number;
        sigBefore: string;
        retried: boolean;
      } | null = null;
      // True while the Scrub mode is enabled (Scrub button LED on); gates the widget paging.
      let scrubModeEnabled = false;
      let isJogOverrideActive = false;
      // Switches the "Jog Wheel" sub page area to its binding-less override sub page while the
      // Plug-In page is active (and back to Scrub/Jog on deactivation).
      const applyJogOverride = (mapping: MR_ActiveMapping) => {
        const subPage = jogWheelSubPages.overrideSubPage;
        if (!subPage) {
          return;
        }
        try {
          subPage.mAction.mActivate.trigger(mapping);
          isJogOverrideActive = true;
          console.log("[plugin-page] jog override on");
        } catch (error) {
          console.log("[plugin-page] jog override error: " + String(error));
        }
      };
      const removeJogOverride = (mapping: MR_ActiveMapping) => {
        if (!isJogOverrideActive) {
          return;
        }
        const subPage = scrubModeEnabled ? jogWheelSubPages.jog : jogWheelSubPages.scrub;
        if (!subPage) {
          return;
        }
        try {
          subPage.mAction.mActivate.trigger(mapping);
          isJogOverrideActive = false;
          console.log("[plugin-page] jog override off");
        } catch (error) {
          console.log("[plugin-page] jog override error: " + String(error));
        }
      };
      const pageSignature = (context: MR_ActiveDevice) => {
        const parts: string[] = [];
        for (let i = 0; i < 8; i++) {
          const surfaceValue = mainEncoders[i];
          let value = "";
          if (surfaceValue) {
            try {
              value = String(Math.round(surfaceValue.getProcessValue(context) * 1000));
            } catch (error) {
              value = "?";
            }
          }
          parts.push((mainTitles[i] || "") + "@" + value);
        }
        return parts.join("|");
      };
      const isNonEmptySignature = (signature: string) => signature.replace(/[|@]/g, "") !== "";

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
          console.log("[plugin-page] wheel paging trigger error: " + String(error));
        }
      };

      const pageTitles = () => {
        const titles: string[] = [];
        for (let i = 0; i < 8; i++) {
          titles.push(mainTitles[i] || "");
        }
        return titles;
      };

      // TEMP probe: dumps the DirectAccess parameter list (titles + automatable flag, `*` =
      // automatable) of the slot matching the current slot title.
      const logSlotParameters = (mapping: MR_ActiveMapping) => {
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
          if (typeof insertsId !== "number") {
            return;
          }
          const slotCount = da.getNumberOfChildObjects(mapping, insertsId);
          for (let s = 0; s < slotCount; s++) {
            const sid = da.getChildObjectID(mapping, insertsId, s);
            if (da.getObjectTitle(mapping, sid) !== currentSlotTitle) {
              continue;
            }
            if (da.getNumberOfChildObjects(mapping, sid) <= 0) {
              return;
            }
            const childId = da.getChildObjectID(mapping, sid, 0);
            const paramCount = da.getNumberOfParameters(mapping, childId);
            let automatableCount = 0;
            let line = "";
            let lineStart = 0;
            for (let p = 0; p < paramCount; p++) {
              let entry = "?";
              try {
                const tag = da.getParameterTagByIndex(mapping, childId, p);
                const title = da.getParameterTitle(mapping, childId, tag, 40);
                const automatable = da.isParameterAutomatable(mapping, childId, tag);
                if (automatable) {
                  automatableCount++;
                }
                entry = JSON.stringify(title) + (automatable ? "*" : "");
              } catch (error) {
                entry = "?";
              }
              line += (p > lineStart ? "," : "") + entry;
              if ((p + 1) % 16 === 0 || p === paramCount - 1) {
                console.log("[plugin-page] DA params " + lineStart + "-" + p + ": " + line);
                lineStart = p + 1;
                line = "";
              }
            }
            console.log(
              "[plugin-page] DA params slot=" +
                JSON.stringify(currentSlotTitle) +
                " count=" +
                paramCount +
                " automatable=" +
                automatableCount,
            );
            return;
          }
        } catch (error) {
          console.log("[plugin-page] DA params error: " + String(error));
        }
      };

      // Auto-discovers the number of parameter banks of the current plugin. The parameter bank
      // zone actions can be triggered programmatically (verified on hardware): reset to the first
      // bank, then step through all banks with mNextBank until the page content signature (the
      // parameter names + values of the 8 main encoders) returns to the first page, count the
      // steps and reset to page 1 again. Each step polls until the content changed (about one
      // timer tick), so the walk takes only as long as the host needs to update the parameters.
      // Discovered counts are cached per plugin name for the rest of the session.
      const MAX_DISCOVERY_STEPS = 64;
      let discoveryToken = 0;
      let discoveryRunning = false;
      const knownBankCounts: Record<string, number> = {};
      const discoverBankCount = (context: MR_ActiveDevice, mapping: MR_ActiveMapping) => {
        const token = ++discoveryToken;
        discoveryRunning = true;
        console.log("[plugin-page] discovery start (slot=" + JSON.stringify(currentSlotTitle) + ")");
        try {
          actions.mResetBank.trigger(mapping);
        } catch (error) {
          console.log("[plugin-page] discovery reset error: " + String(error));
        }
        timerUtils.setTimeout(
          context,
          "pluginBankDiscoverReset0",
          (c0) => {
            if (token !== discoveryToken || !encoderPage.isActive.get(c0)) {
              return;
            }
            const firstSig = pageSignature(c0);
            console.log("[plugin-page] discovery firstSig=" + JSON.stringify(firstSig));

            const cancelled = (ctx: MR_ActiveDevice) => {
              if (token !== discoveryToken || !encoderPage.isActive.get(ctx)) {
                discoveryRunning = false;
                console.log("[plugin-page] discovery cancelled");
                return true;
              }
              return false;
            };

            const finish = (pageCount: number, ctx: MR_ActiveDevice) => {
              currentBankCount = Math.max(1, pageCount);
              currentBank = 1;
              if (currentPluginName) {
                knownBankCounts[currentPluginName] = currentBankCount;
              }
              console.log(
                "[plugin-page] discovery done: pages=" +
                  currentBankCount +
                  " (plugin=" +
                  JSON.stringify(currentPluginName) +
                  ")",
              );
              try {
                actions.mResetBank.trigger(mapping);
              } catch (error) {
                console.log("[plugin-page] discovery reset error: " + String(error));
              }
              timerUtils.setTimeout(
                ctx,
                "pluginBankDiscoverFinalReset",
                (c2) => {
                  discoveryRunning = false;
                  console.log(
                    "[plugin-page] discovery reset sig ok=" +
                      (pageSignature(c2) === firstSig) +
                      " bank=" +
                      currentBank +
                      "/" +
                      currentBankCount,
                  );
                  if (encoderPage.isActive.get(c2)) {
                    setBannerState(c2);
                  }
                },
                0.5,
              );
            };

            const poll = (ctx: MR_ActiveDevice, k: number, prevSig: string, attempt: number) => {
              timerUtils.setTimeout(
                ctx,
                "pluginBankDiscover" + k + "_" + attempt,
                (c1) => {
                  if (cancelled(c1)) {
                    return;
                  }
                  const sig = pageSignature(c1);
                  if (sig !== prevSig) {
                    if (sig === firstSig) {
                      // Wrapped around to the first page after k steps: k pages in total.
                      finish(k, c1);
                      return;
                    }
                    if (k >= MAX_DISCOVERY_STEPS) {
                      discoveryRunning = false;
                      console.log("[plugin-page] discovery aborted (max steps)");
                      return;
                    }
                    triggerNextStep(c1, k + 1, sig);
                    return;
                  }
                  if (attempt >= 8) {
                    // Content did not change within ~0.8 s: the host clamped after k - 1 pages.
                    finish(Math.max(1, k - 1), c1);
                    return;
                  }
                  poll(c1, k, prevSig, attempt + 1);
                },
                0.1,
              );
            };

            const triggerNextStep = (ctx: MR_ActiveDevice, k: number, prevSig: string) => {
              if (cancelled(ctx)) {
                return;
              }
              try {
                actions.mNextBank.trigger(mapping);
              } catch (error) {
                console.log("[plugin-page] discovery trigger error: " + String(error));
              }
              poll(ctx, k, prevSig, 0);
            };

            triggerNextStep(c0, 1, firstSig);
          },
          0.5,
        );
      };

      // Restarts the bank-count discovery after a quiet period (used when the user pages manually
      // while a discovery is running - that would corrupt the discovered count).
      const deferDiscovery = (context: MR_ActiveDevice) => {
        timerUtils.setTimeout(
          context,
          "pluginBankDiscoverDefer",
          (timeoutContext) => {
            if (
              encoderPage.isActive.get(timeoutContext) &&
              currentBankCount <= 0 &&
              !discoveryRunning &&
              lastMapping
            ) {
              discoverBankCount(timeoutContext, lastMapping);
            }
          },
          3.0,
        );
      };

      const setBannerState = (context: MR_ActiveDevice) => {
        const pageSuffix =
          currentBankCount > 1
            ? " - " + currentBank + "/" + currentBankCount
            : currentBank > 1
              ? " - " + currentBank
              : "";
        const suffix = currentSlotTitle ? " - Insert " + currentSlotTitle + pageSuffix : "";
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

      // Scans the DirectAccess insert-slot tree of the selected track. Only call this from timer
      // callbacks (never from host value callbacks or press handlers).
      interface InsertSlotScanResult {
        lastOccupiedTitle: string | null;
        /** Titles (slot numbers as strings) of all occupied slots, in slot order. */
        occupiedTitles: string[];
      }

      const scanInsertSlots = (
        mapping: MR_ActiveMapping,
        verbose: boolean,
      ): InsertSlotScanResult => {
        const result: InsertSlotScanResult = {
          lastOccupiedTitle: null,
          occupiedTitles: [],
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
                result.occupiedTitles.push(title);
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

      // TEMPORARY diagnostics (plugin-page): learn what the viewer callbacks provide.
      insertEffectsViewer.mOnTitleChange = (context, mapping, title) => {
        lastMapping = mapping;
        const newTitle = title || "";
        const slotChanged = newTitle !== currentSlotTitle;
        currentSlotTitle = newTitle;
        console.log("[plugin-page] viewer title: " + JSON.stringify(title));
        if (slotChanged) {
          discoveryToken++; // cancel a running discovery
          discoveryRunning = false;
          currentBank = 1;
          currentBankCount = 0;
          firstPageSig = null;
          pendingBankCheck = null;
        }
        if (encoderPage.isActive.get(context)) {
          if (!isJogOverrideActive) {
            applyJogOverride(mapping);
          }
          if (slotChanged && !discoveryRunning) {
            discoverBankCount(context, mapping);
          }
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
        const newPluginName = pluginName || "";
        const pluginChanged = newPluginName !== currentPluginName;
        currentPluginName = newPluginName;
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
        if (pluginChanged) {
          discoveryToken++; // cancel a running discovery
          discoveryRunning = false;
          currentBank = 1;
          firstPageSig = null;
          pendingBankCheck = null;
          const known = newPluginName ? knownBankCounts[newPluginName] : undefined;
          if (typeof known === "number") {
            currentBankCount = known;
            console.log("[plugin-page] known plugin -> pages=" + known);
          } else {
            currentBankCount = 0;
            if (encoderPage.isActive.get(context)) {
              discoverBankCount(context, mapping);
            }
          }
        }
        if (encoderPage.isActive.get(context)) {
          setBannerState(context);
        }
      };

      // Track the titles of the 8 main-unit encoders: together with their values they form the
      // page content signature used to detect bank wrap/clamp. Pure JS in the callback.
      let mainChannelCount = 0;
      for (let i = 0; i < mappingDependencies.channelElements.length && mainChannelCount < 8; i++) {
        if (isExtenderChannel(i)) {
          continue;
        }
        const mainIndex = mainChannelCount;
        mainChannelCount++;
        const pluginEncoder = mappingDependencies.channelElements[i].encoder;
        mainEncoders[mainIndex] = pluginEncoder.mEncoderValue;
        pluginEncoder.mOnEncoderValueTitleChange.addCallback((context, title1, title2) => {
          // title1 is the group/plugin title, title2 is the parameter name (see the default
          // parameter name builder in ChannelTextManager).
          const parameterName = title2 || "";
          if (parameterName !== (mainTitles[mainIndex] || "")) {
            console.log(
              "[plugin-page] encTitle[" +
                mainIndex +
                "]: t1=" +
                JSON.stringify(title1) +
                " t2=" +
                JSON.stringify(parameterName),
            );
            mainTitles[mainIndex] = parameterName;
          }
          if (currentBank === 1 && encoderPage.isActive.get(context)) {
            const signature = pageSignature(context);
            if (isNonEmptySignature(signature)) {
              firstPageSig = signature;
            }
          }
        });
      }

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
                " occupied=" +
                JSON.stringify(info.occupiedTitles),
            );
            if (info.lastOccupiedTitle !== null && info.lastOccupiedTitle !== currentSlotTitle) {
              reverseWrapTarget = info.lastOccupiedTitle;
              reverseWrapAttempts = 0;
              // Try a burst: trigger mNext as many times as there are occupied slots between the
              // current one and the last one, all at once. If the host coalesces the triggers,
              // stepReverseWrap continues one step at a time.
              const currentOrdinal = info.occupiedTitles.indexOf(currentSlotTitle);
              const targetOrdinal = info.occupiedTitles.indexOf(info.lastOccupiedTitle);
              const steps =
                currentOrdinal >= 0 && targetOrdinal > currentOrdinal
                  ? targetOrdinal - currentOrdinal
                  : 1;
              if (steps > 1) {
                console.log(
                  "[plugin-page] wrap prev: burst " +
                    steps +
                    " x mNext from " +
                    JSON.stringify(currentSlotTitle),
                );
                for (let i = 0; i < steps; i++) {
                  viewerActions.mNext.trigger(mapping);
                }
                timerUtils.setTimeout(
                  timeoutContext,
                  "pluginSlotReverseBurstCheck",
                  (checkContext) => {
                    console.log(
                      "[plugin-page] wrap prev: after burst title=" +
                        JSON.stringify(currentSlotTitle),
                    );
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

        // Track the parameter bank page for the " - N/M" banner suffix. No host calls here: the
        // page count is learned from the page content signature (see checkPendingBank). The host
        // wraps around in both directions (next on the last page -> 1, prev on page 1 -> last).
        const checkPendingBank = (context: MR_ActiveDevice) => {
          const check = pendingBankCheck;
          if (!check) {
            return;
          }
          const sigAfter = pageSignature(context);
          const changed = sigAfter !== check.sigBefore;
          console.log(
            "[plugin-page] bank check: dir=" +
              (check.delta < 0 ? "prev" : "next") +
              " changed=" +
              changed +
              " prev=" +
              check.previousBank +
              " now=" +
              currentBank +
              "/" +
              currentBankCount +
              " sigBefore=" +
              JSON.stringify(check.sigBefore) +
              " sigAfter=" +
              JSON.stringify(sigAfter) +
              " firstSig=" +
              JSON.stringify(firstPageSig),
          );
          if (!changed && !check.retried) {
            // The host may update the parameter values asynchronously - re-check once more.
            check.retried = true;
            console.log("[plugin-page] bank check: no change yet -> retry");
            timerUtils.setTimeout(
              context,
              "pluginSlotBankCheck",
              (timeoutContext) => checkPendingBank(timeoutContext),
              0.4,
            );
            return;
          }
          pendingBankCheck = null;
          if (check.delta < 0) {
            if (!changed) {
              // The host clamps at the first page.
              currentBank = check.previousBank;
            } else if (check.previousBank === 1 && currentBankCount > 1) {
              // The host wrapped around to the last page.
              currentBank = currentBankCount;
            }
          } else if (!changed) {
            // The host clamps at the last page: the previous bank was the last one.
            currentBankCount = Math.max(1, check.previousBank);
            currentBank = currentBankCount;
          } else if (
            firstPageSig !== null &&
            sigAfter === firstPageSig &&
            check.previousBank > 1
          ) {
            // The host wrapped around to the first page: the previous bank was the last one.
            currentBankCount = check.previousBank;
            currentBank = 1;
          }
          if (currentBank === 1 && isNonEmptySignature(sigAfter)) {
            firstPageSig = sigAfter;
          }
          setBannerState(context);
        };

        const updateBank = (context: MR_ActiveDevice, delta: number) => {
          if (!encoderPage.isActive.get(context)) {
            return;
          }
          const shift = Boolean(globalState.isShiftModeActive.get(context));
          const channelButtonsPageBanks = mappingDependencies.options
            .mapChannelButtonsToParameterPageNavigation
            ? !shift
            : shift;
          if (!channelButtonsPageBanks) {
            return;
          }
          if (discoveryRunning) {
            // A manual page step while the bank-count discovery walks the banks would corrupt the
            // discovered maximum: cancel it and restart after a quiet period.
            discoveryToken++;
            discoveryRunning = false;
            currentBankCount = 0;
            console.log("[plugin-page] discovery interrupted by user - restart deferred");
            deferDiscovery(context);
          }
          const previousBank = currentBank;
          const sigBefore = pageSignature(context);
          if (previousBank === 1 && isNonEmptySignature(sigBefore)) {
            firstPageSig = sigBefore;
          }
          if (delta > 0) {
            currentBank =
              currentBankCount > 0 && currentBank >= currentBankCount ? 1 : currentBank + 1;
          } else {
            currentBank =
              currentBank <= 1 ? (currentBankCount > 1 ? currentBankCount : 1) : currentBank - 1;
          }
          pendingBankCheck = {
            previousBank: previousBank,
            delta: delta,
            sigBefore: sigBefore,
            retried: false,
          };
          console.log(
            "[plugin-page] bank " +
              (delta < 0 ? "prev" : "next") +
              ": " +
              previousBank +
              " -> " +
              currentBank +
              " (count=" +
              currentBankCount +
              ")",
          );
          setBannerState(context);
          timerUtils.setTimeout(
            context,
            "pluginSlotBankCheck",
            (timeoutContext) => checkPendingBank(timeoutContext),
            0.45,
          );
        };
        channelButtons.left.addPressCallback((context) => updateBank(context, -1));
        channelButtons.right.addPressCallback((context) => updateBank(context, +1));

        if (device === mainDevices[0]) {
          // Scrub wheel: while the Plug-In page is active AND the Scrub mode is enabled, the
          // wheel pages through the plugin's parameter banks. The host action is driven by the
          // action bindings on the "Plugin Wheel Paging On" sub page (see setWheelPaging); the
          // Jog Wheel sub page area itself is switched to its binding-less override sub page while
          // this page is active (see applyJogOverride), so no Jog/Nudge commands fire on the wheel.
          const scrubButton = device.controlSectionElements.buttons.scrub;
          if (scrubButton) {
            scrubButton.addPressCallback((context) => {
              scrubModeEnabled = !scrubModeEnabled;
              console.log("[plugin-page] scrub mode -> " + scrubModeEnabled);
              if (encoderPage.isActive.get(context)) {
                // Mirror the LED state of the Scrub/Jog toggle and gate the wheel paging.
                scrubButton.setLedValue(context, scrubModeEnabled ? 1 : 0);
                if (lastMapping) {
                  setWheelPaging(lastMapping, scrubModeEnabled);
                }
              }
            });
          }
          const jogWheel = device.controlSectionElements.jogWheel;
          jogWheel.addJogCallback((context, integerDifference) => {
            if (!encoderPage.isActive.get(context) || !scrubModeEnabled) {
              return;
            }
            console.log("[plugin-page] jog " + (integerDifference < 0 ? "left" : "right"));
            updateBank(context, integerDifference < 0 ? -1 : +1);
          });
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
        if (lastMapping) {
          applyJogOverride(lastMapping);
          setWheelPaging(lastMapping, scrubModeEnabled);
          if (currentBankCount <= 0 && !discoveryRunning) {
            discoverBankCount(context, lastMapping);
          }
        }
        setBannerState(context);
      };

      const originalOnDeactivated = encoderPage.onDeactivated.bind(encoderPage);
      encoderPage.onDeactivated = (context: MR_ActiveDevice) => {
        console.log("[plugin-page] onDeactivated -> channel LEDs off");
        discoveryToken++; // cancel a running bank-count discovery
        discoveryRunning = false;
        originalOnDeactivated(context);
        setChannelButtonLeds(context, 0);
        if (lastMapping) {
          setWheelPaging(lastMapping, false);
          removeJogOverride(lastMapping);
        }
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
