import { EncoderMappingDependencies, EncoderPageConfig } from "./EncoderPage";
import { EncoderPageGroup } from "./EncoderPageGroup";
import { setJogWheelSuppressor, setScrubButtonOwner } from "../jogWheelGate";
import { LedButton } from "/decorators/surface-elements/LedButton";
import { Device, MainDevice } from "/devices";
import type { McuSurfaceOptions } from "/engine/mcu/options";
import { SegmentDisplayManager } from "/midi/managers/SegmentDisplayManager";
import { GlobalState } from "/state";
import { TimerUtils } from "/util";

/**
 * The configuration object for an encoder mapping. An encoder mapping maps a number of encoder
 * pages to a specified button.
 */
export interface EncoderMappingConfig {
  /**
   * A function that – given a `MainDevice` – returns the device's button that will be mapped to the
   * provided encoder pages.
   */
  activatorButtonSelector: (device: MainDevice) => LedButton;

  pages: EncoderPageConfig[];

  /**
   * Overrides `options.mapChannelButtonsToParameterPageNavigation` for this group. Used for groups
   * whose pages page a parameter bank with the Channel ◀ ▶ buttons themselves (e.g. the Instrument
   * group: VST Quick Controls / strip effects) and therefore cycle pages only via the activator
   * button.
   */
  mapChannelButtonsToParameterPageNavigation?: boolean;
}

export class EncoderMapper {
  private readonly dependencies: EncoderMappingDependencies;

  constructor(
    page: MR_FactoryMappingPage,
    devices: Device[],
    mixerBankChannels: MR_MixerBankChannel[],
    segmentDisplayManager: SegmentDisplayManager,
    globalState: GlobalState,
    options: McuSurfaceOptions,
    timerUtils: TimerUtils,
  ) {
    const mainDevices = devices.filter((device) => device instanceof MainDevice) as MainDevice[];

    this.dependencies = {
      page,
      encoderSubPageArea: page.makeSubPageArea("Encoders"),
      mainDevices,
      devices,
      deviceButtons: mainDevices.map(
        (device) => (device as MainDevice).controlSectionElements.buttons,
      ),
      channelElements: devices.flatMap((device) => device.channelElements),
      mixerBankChannels,
      channelTextManagers: devices.flatMap((device) => device.lcdManager.channelTextManagers),
      segmentDisplayManager,
      globalState,
      options,
      timerUtils,
    };

    // Jog wheel rotation scrolls encoder pages while a multi-page encoder view is active.
    // Single-page views (e.g. the Plug-In page) keep their own wheel handling and ignore this.
    const jogWheel = mainDevices[0]?.controlSectionElements.jogWheel;
    if (jogWheel) {
      jogWheel.addJogCallback((context, integerDifference) => {
        const activeGroup = EncoderPageGroup.getActiveInstance(context);
        if (activeGroup) {
          activeGroup.handleJogWheel(context, integerDifference);
        }
      });
    }
    // Suppress the wheel's host Jog/Nudge/Zoom commands only while an encoder view is actually
    // using the wheel for its own paging (SCRUB-enabled page scrolling on multi-page views, or
    // the Plug-In page's Scrub bank paging) — otherwise the wheel keeps its default
    // behaviour.
    setJogWheelSuppressor((context) => {
      const activeGroup = EncoderPageGroup.getActiveInstance(context);
      return activeGroup ? activeGroup.shouldSuppressJogCommands(context) : false;
    });
    // The SCRUB button belongs to encoder views that use the wheel for paging; the global
    // Scrub/Jog mode toggle must not fire there.
    setScrubButtonOwner((context) => {
      const activeGroup = EncoderPageGroup.getActiveInstance(context);
      return activeGroup ? activeGroup.ownsScrubButton(context) : false;
    });
  }

  applyEncoderMappingConfigs(configs: EncoderMappingConfig[]) {
    for (const config of configs) {
      new EncoderPageGroup(this.dependencies, config);
    }
  }
}
