import { EncoderMapper, EncoderMappingConfig } from "./EncoderMapper";
import * as pageConfigs from "./page-configs";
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
        pageConfigs.trackQuickControls(hostAccess),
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
      pages: [pageConfigs.eq(hostAccess)],
    },

    // Send
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).send,
      pages: [pageConfigs.sends(hostAccess), ...pageConfigs.allAvailableCuePages],
    },

    // Plug-In
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).plugin,
      pages: [pageConfigs.focusedInsertEffect(hostAccess, options)],
    },

    // Instrument
    {
      activatorButtonSelector: (device) => selectAssignButtons(device).instrument,
      pages: [
        pageConfigs.vstQuickControls(hostAccess), 
        // --- REPLACE THE BUNDLED "stripEffects" WITH THESE: ---
        pageConfigs.stripEffectGate(hostAccess),
        pageConfigs.stripEffectCompressor(hostAccess),
        pageConfigs.stripEffectTools(hostAccess),
        pageConfigs.stripEffectSaturator(hostAccess),
        pageConfigs.stripEffectLimiter(hostAccess)
      ],
    },
  ];

  if (options.configureEncoderMappings) {
    encoderMappingConfigs = options.configureEncoderMappings(encoderMappingConfigs, page);
  }

  encoderMapper.applyEncoderMappingConfigs(encoderMappingConfigs);
}
