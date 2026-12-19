import { EncoderMapper, EncoderMappingConfig } from "./EncoderMapper";
import * as pageConfigs from "./page-configs";
import {
  eqPages,
  quickControlsPages,
  sendsPages,
  stripEffectPages,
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

    // Track (the DirectAccess-filtered Quick Controls page is the first page, so pressing the
    // Track / "Page Up" button activates it)
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).track,
      pages: [
        ...quickControlsPages(hostAccess, options),
        pageConfigs.monitor,
        pageConfigs.inputGain,
        pageConfigs.inputPhase,
        pageConfigs.lowCut,
        pageConfigs.highCut,
      ],
    },

    // EQ
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).eq,
      pages: eqPages(hostAccess, options),
    },

    // Send
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).send,
      pages: [...sendsPages(hostAccess, options), ...pageConfigs.allAvailableCuePages],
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
