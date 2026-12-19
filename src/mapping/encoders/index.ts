import { EncoderMapper, EncoderMappingConfig } from "./EncoderMapper";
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
        ...quickControlsPages(hostAccess, options),
        trackChannelPage(hostAccess, options),
      ],
    },

    // EQ
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).eq,
      pages: eqPages(hostAccess, options),
    },

    // Send: Sends 1 (levels) / Sends 2 (pre/post) / Cues (all cue sends of the selected channel)
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).send,
      pages: [...sendsPages(hostAccess, options), ...cuesPages(hostAccess, options)],
    },

    // Plug-In
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).plugin,
      pages: [pageConfigs.focusedInsertEffect(hostAccess, options)],
    },

    // Instrument — Channel ◀ ▶ page the parameter bank of the active page (VST Quick Controls /
    // strip effects); the Instrument button cycles the pages of this group.
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).instrument,
      pages: [vstQuickControlsPage(hostAccess, options), ...stripEffectPages(hostAccess, options)],
      mapChannelButtonsToParameterPageNavigation: false,
    },
  ];

  if (options.configureEncoderMappings) {
    encoderMappingConfigs = options.configureEncoderMappings(encoderMappingConfigs, page);
  }

  encoderMapper.applyEncoderMappingConfigs(encoderMappingConfigs);
}
