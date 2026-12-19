import { EncoderMapper, EncoderMappingConfig } from "./EncoderMapper";
import type { EncoderPageConfig } from "./EncoderPage";
import * as pageConfigs from "./page-configs";
import {
  cuesPages,
  eqPages,
  quickControlsPages,
  sendsPages,
  stripEffectPages,
  trackChannelPage,
  vstQuickControlsPage,
} from "./track-page-configs";
import { Device, MainDevice } from "/devices";
import type { McuSurfaceOptions } from "/engine/mcu/options";
import { SegmentDisplayManager } from "/midi/managers/SegmentDisplayManager";
import { GlobalState } from "/state";
import { TimerUtils } from "/util";

export function bindEncoders(
  page: MR_FactoryMappingPage,
  devices: Device[],
  mixerBankChannels: MR_MixerBankChannel[],
  segmentDisplayManager: SegmentDisplayManager,
  globalState: GlobalState,
  options: McuSurfaceOptions,
  timerUtils: TimerUtils,
) {
  const encoderMapper = new EncoderMapper(
    page,
    devices,
    mixerBankChannels,
    segmentDisplayManager,
    globalState,
    options,
    timerUtils,
  );

  const selectAssignButtons = (device: MainDevice) =>
    device.controlSectionElements.buttons.encoderAssign;

  const hostAccess = page.mHostAccess;

  // Defensive builder wrapper: a failing view builder (e.g. host object access issues) is logged
  // instead of aborting the whole mapping build (which would leave every view button dead).
  const safePages = (
    viewName: string,
    build: () => EncoderPageConfig[],
  ): EncoderPageConfig[] => {
    try {
      return build();
    } catch (error) {
      console.log("[encoders] failed to build view '" + viewName + "': " + error);
      return [];
    }
  };

  let encoderMappingConfigs: EncoderMappingConfig[] = [
    // Pan (Defining Pan first so it is activated by default)
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).pan,
      pages: [pageConfigs.pan(options.resetPanOnEncoderPush)],
    },

    // Track: page 1 = Quick Controls (direct-access filtered), page 2 = selected-track Channel
    // input controls (Monitor, Input Gain, Input Phase, Low Cut Freq, High Cut Freq).
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).track,
      pages: [
        ...safePages("Quick Controls", () => quickControlsPages(hostAccess, options)),
        ...safePages("Channel", () => [trackChannelPage(hostAccess, options)]),
      ],
    },

    // EQ
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).eq,
      pages: safePages("Equalizer", () => eqPages(hostAccess, options)),
    },

    // Send: Sends 1 (levels) / Sends 2 (pre/post) / Cues (all cue sends of the selected channel)
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).send,
      pages: [
        ...safePages("Sends", () => sendsPages(hostAccess, options)),
        ...safePages("Cues", () => cuesPages(hostAccess, options)),
      ],
    },

    // Plug-In
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).plugin,
      pages: [
        ...safePages("Plugin", () => [pageConfigs.focusedInsertEffect(hostAccess, options)]),
      ],
    },

    // Instrument — Channel ◀ ▶ page the parameter bank of the active page (VST Quick Controls /
    // strip effects); the Instrument button cycles the pages of this group.
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).instrument,
      pages: [
        ...safePages("VST Quick Controls", () => [vstQuickControlsPage(hostAccess, options)]),
        ...safePages("Strip Effects", () => stripEffectPages(hostAccess, options)),
      ],
      mapChannelButtonsToParameterPageNavigation: false,
    },
  ];

  // Drop groups whose pages all failed to build (an empty group cannot be mapped).
  encoderMappingConfigs = encoderMappingConfigs.filter((config) => config.pages.length > 0);

  if (options.configureEncoderMappings) {
    encoderMappingConfigs = options.configureEncoderMappings(encoderMappingConfigs, page);
  }

  encoderMapper.applyEncoderMappingConfigs(encoderMappingConfigs);
}
